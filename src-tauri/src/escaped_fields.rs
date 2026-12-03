//! Campos de texto plano delimitados por un separador.
//!
//! Los contratos de repasos guardan líneas legibles, no JSON. Un valor puede
//! contener el separador o un salto de línea, así que se escapa con barra
//! invertida. `split_escaped_fields` conserva los escapes y cada campo se
//! desescapa después.

/// Escapa `\`, `|`, `=`, `;` y los saltos de línea.
pub fn escape_field(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    for character in value.chars() {
        match character {
            '\\' | '|' | '=' | ';' => {
                out.push('\\');
                out.push(character);
            }
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            _ => out.push(character),
        }
    }
    out
}

/// Deshace `escape_field`.
pub fn unescape_field(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    let mut characters = value.chars();
    while let Some(character) = characters.next() {
        if character != '\\' {
            out.push(character);
            continue;
        }
        match characters.next() {
            Some('n') => out.push('\n'),
            Some('r') => out.push('\r'),
            Some(next) => out.push(next),
            None => out.push('\\'),
        }
    }
    out
}

/// Divide por `separator` sin romper los separadores escapados.
pub fn split_escaped_fields(text: &str, separator: char) -> Vec<String> {
    let mut parts = Vec::new();
    let mut current = String::new();
    let mut escaped = false;
    for character in text.chars() {
        if escaped {
            current.push('\\');
            current.push(character);
            escaped = false;
            continue;
        }
        if character == '\\' {
            escaped = true;
            continue;
        }
        if character == separator {
            parts.push(std::mem::take(&mut current));
            continue;
        }
        current.push(character);
    }
    if escaped {
        current.push('\\');
    }
    parts.push(current);
    parts
}

#[cfg(test)]
mod tests {
    use super::{escape_field, split_escaped_fields, unescape_field};

    #[test]
    fn round_trip_escapes_separators_and_newlines() {
        let original = "a|b;c=d\\e\nf\r";
        let escaped = escape_field(original);
        assert_eq!(escaped, "a\\|b\\;c\\=d\\\\e\\nf\\r");
        assert_eq!(unescape_field(&escaped), original);
    }

    #[test]
    fn split_respects_escaped_separators() {
        let fields = split_escaped_fields(r"a\|b|c", '|');
        assert_eq!(fields.len(), 2);
        assert_eq!(unescape_field(&fields[0]), "a|b");
        assert_eq!(unescape_field(&fields[1]), "c");
    }
}
