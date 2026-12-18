/*!
 * Descarga de imágenes remotas con la dirección IP fijada.
 *
 * La validación de la URL y de las direcciones resueltas se hace aquí, en
 * Rust, no en el frontend: el WebView no puede decidir a qué IP se conecta y
 * una comprobación solo en TypeScript dejaría una ventana TOCTOU/DNS
 * rebinding entre validar y descargar. `resolve_to_addrs` de reqwest fija la
 * conexión a las IPs validadas manteniendo el hostname original para `Host`,
 * SNI y verificación del certificado.
 */

use reqwest::{header, redirect::Policy, Client};
use serde::Serialize;
use std::net::{IpAddr, SocketAddr};
use std::time::Duration;
use url::{Host, Url};

const MAX_IMAGE_BYTES: usize = 10 * 1024 * 1024;
const DNS_TIMEOUT: Duration = Duration::from_secs(5);
const CONNECT_TIMEOUT: Duration = Duration::from_secs(5);
const REQUEST_TIMEOUT: Duration = Duration::from_secs(20);
const USER_AGENT: &str = concat!("SinNotas/", env!("CARGO_PKG_VERSION"));

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteImagePayload {
    pub bytes: Vec<u8>,
    pub content_type: String,
}

enum HostKind {
    Name(String),
    Literal,
}

struct Target {
    url: Url,
    host: HostKind,
    port: u16,
}

fn is_blocked_ipv4(octets: [u8; 4]) -> bool {
    let [a, b, c, d] = octets;
    a == 0 // 0.0.0.0/8
        || a == 10 // 10.0.0.0/8
        || (a == 100 && (64..=127).contains(&b)) // 100.64.0.0/10
        || a == 127 // 127.0.0.0/8
        || (a == 169 && b == 254) // 169.254.0.0/16 (IMDS incluido)
        || (a == 172 && (16..=31).contains(&b)) // 172.16.0.0/12
        || (a == 192 && b == 168) // 192.168.0.0/16
        || (a == 192 && b == 0 && c == 0 && d <= 7) // 192.0.0.0/29
        || (a == 198 && (b == 18 || b == 19)) // 198.18.0.0/15 (benchmarking)
        || (224..=239).contains(&a) // 224.0.0.0/4 (multicast)
        || (a == 255 && b == 255 && c == 255 && d == 255) // broadcast
}

fn is_public_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => !is_blocked_ipv4(v4.octets()),
        IpAddr::V6(v6) => {
            let s = v6.segments();
            if s.iter().all(|group| *group == 0) {
                return false; // ::
            }
            if s[..7].iter().all(|group| *group == 0) && s[7] == 1 {
                return false; // ::1
            }
            if s[0] & 0xffc0 == 0xfe80 {
                return false; // fe80::/10
            }
            if s[0] & 0xfe00 == 0xfc00 {
                return false; // fc00::/7
            }
            if s[0] & 0xff00 == 0xff00 {
                return false; // ff00::/8 (multicast)
            }
            // NAT64: 64:ff9b::/96 y 64:ff9b:1::/48 pueden traducir a IPs privadas.
            if s[0] == 0x0064 && s[1] == 0xff9b && (s[2] == 0 || s[2] == 1) {
                return false;
            }
            if s[..5].iter().all(|group| *group == 0) && s[5] == 0xffff {
                return false; // ::ffff:0:0/96 (IPv4-mapeada)
            }
            true
        }
    }
}

fn validate_target(raw: &str) -> Result<Target, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("La URL de la imagen está vacía.".to_string());
    }
    let url = Url::parse(trimmed)
        .map_err(|_| "URL no permitida por motivos de seguridad.".to_string())?;
    match url.scheme() {
        "https" | "http" => {}
        _ => return Err("Solo se permiten URLs http(s).".to_string()),
    }
    let port = url
        .port_or_known_default()
        .ok_or_else(|| "La URL no tiene un puerto válido.".to_string())?;
    let host = match url.host() {
        Some(Host::Domain(domain)) => {
            let domain = domain.to_ascii_lowercase();
            if domain.is_empty() {
                return Err("La URL no tiene host.".to_string());
            }
            HostKind::Name(domain)
        }
        Some(Host::Ipv4(ip)) => {
            if !is_public_ip(IpAddr::V4(ip)) {
                return Err("El host de la imagen no es público.".to_string());
            }
            HostKind::Literal
        }
        Some(Host::Ipv6(ip)) => {
            if !is_public_ip(IpAddr::V6(ip)) {
                return Err("El host de la imagen no es público.".to_string());
            }
            HostKind::Literal
        }
        None => return Err("La URL no tiene host.".to_string()),
    };
    Ok(Target { url, host, port })
}

async fn resolve_validated(host: &str, port: u16) -> Result<Vec<SocketAddr>, String> {
    let lookup = tokio::net::lookup_host((host, port));
    let addrs: Vec<SocketAddr> = tokio::time::timeout(DNS_TIMEOUT, lookup)
        .await
        .map_err(|_| "La resolución DNS tardó demasiado.".to_string())?
        .map_err(|error| format!("No se pudo resolver el host: {error}"))?
        .collect();
    if addrs.is_empty() {
        return Err("El host no tiene direcciones.".to_string());
    }
    // Se rechaza el conjunto completo si alguna respuesta no es pública:
    // filtrar podría dejar elegir al atacante qué dirección se usa.
    if addrs.iter().any(|addr| !is_public_ip(addr.ip())) {
        return Err("El host resuelve a una dirección no pública.".to_string());
    }
    Ok(addrs)
}

fn build_client(addrs: &[SocketAddr], host: Option<&str>) -> Result<Client, String> {
    let mut builder = Client::builder()
        .user_agent(USER_AGENT)
        .redirect(Policy::none())
        // Un proxy volvería a resolver el host y dejaría sin efecto el pin.
        .no_proxy()
        .connect_timeout(CONNECT_TIMEOUT)
        .timeout(REQUEST_TIMEOUT)
        // Cliente nuevo por petición: evita reutilizar un pin obsoleto del pool.
        .pool_max_idle_per_host(0);
    if let Some(host) = host {
        let pinned: Vec<SocketAddr> = addrs
            .iter()
            .map(|addr| SocketAddr::new(addr.ip(), 0))
            .collect();
        builder = builder.resolve_to_addrs(host, &pinned);
    }
    builder
        .build()
        .map_err(|error| format!("No se pudo crear el cliente HTTP: {error}"))
}

#[tauri::command]
pub async fn fetch_remote_image(source: String) -> Result<RemoteImagePayload, String> {
    let target = validate_target(&source)?;
    let (addrs, pin_host) = match &target.host {
        HostKind::Name(host) => (
            Some(resolve_validated(host, target.port).await?),
            Some(host.as_str()),
        ),
        HostKind::Literal => (None, None),
    };
    let client = build_client(addrs.as_deref().unwrap_or(&[]), pin_host)?;

    let mut response = client
        .get(target.url)
        .header(header::ACCEPT, "image/*")
        .send()
        .await
        .map_err(|error| format!("No se pudo descargar la imagen: {error}"))?;
    if !response.status().is_success() {
        return Err(format!("La imagen respondió con {}.", response.status()));
    }

    let content_type = response
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .unwrap_or("")
        .split(';')
        .next()
        .unwrap_or("")
        .trim()
        .to_ascii_lowercase();
    if !content_type.starts_with("image/") {
        return Err(format!(
            "El contenido descargado no es una imagen ({content_type})."
        ));
    }

    if let Some(declared) = response
        .headers()
        .get(header::CONTENT_LENGTH)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.parse::<usize>().ok())
    {
        if declared > MAX_IMAGE_BYTES {
            return Err("La imagen remota es demasiado grande.".to_string());
        }
    }

    let mut bytes = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|error| format!("Error al leer la imagen: {error}"))?
    {
        if bytes.len().saturating_add(chunk.len()) > MAX_IMAGE_BYTES {
            return Err("La imagen remota es demasiado grande.".to_string());
        }
        bytes.extend_from_slice(&chunk);
    }

    Ok(RemoteImagePayload {
        bytes,
        content_type,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rechaza_rangos_privados_y_especiales() {
        for ip in [
            "0.0.0.0",
            "10.0.0.1",
            "100.64.0.1",
            "127.0.0.1",
            "169.254.169.254",
            "172.16.0.1",
            "192.168.1.1",
            "192.0.0.1",
            "198.18.0.1",
            "224.0.0.1",
            "255.255.255.255",
            "::",
            "::1",
            "fe80::1",
            "fc00::1",
            "ff02::1",
            "64:ff9b::a9fe:a9fe",
            "64:ff9b:1::cb00:7100",
            "::ffff:8.8.8.8",
        ] {
            let parsed: IpAddr = ip.parse().unwrap();
            assert!(!is_public_ip(parsed), "{ip} debería estar bloqueada");
        }
    }

    #[test]
    fn permite_ipv4_e_ipv6_publicas() {
        for ip in [
            "1.1.1.1",
            "8.8.8.8",
            "100.128.0.1",
            "172.32.0.1",
            "2606:4700:4700::1111",
        ] {
            let parsed: IpAddr = ip.parse().unwrap();
            assert!(is_public_ip(parsed), "{ip} debería permitirse");
        }
    }

    #[test]
    fn valida_esquema_y_normaliza_ips_obfuscadas() {
        assert!(validate_target("https://example.com/a.png").is_ok());
        assert!(validate_target("http://example.com/a.png").is_ok());
        assert!(validate_target("file:///etc/passwd").is_err());
        assert!(validate_target("data:image/png;base64,AAAA").is_err());
        assert!(validate_target("https://127.1/a.png").is_err());
        assert!(validate_target("https://0x7f000001/a.png").is_err());
        assert!(validate_target("https://2130706433/a.png").is_err());
        assert!(validate_target("https://[64:ff9b::a9fe:a9fe]/a.png").is_err());
    }
}
