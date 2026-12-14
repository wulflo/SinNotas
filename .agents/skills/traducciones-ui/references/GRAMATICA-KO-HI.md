# Gramática mínima para coreano (ko) e hindi (hi)

Reglas solo las necesarias para traducir claves de UI y la bóveda semilla.
Los diccionarios viven en `src/i18n-ko.ts` y `src/i18n-hi.ts`; si falta una
clave se cae al inglés.

## Reglas comunes

- Conservar literalmente: rutas, comandos, `#card`, `==resaltado==`, `::`,
  `$…$`, `{{query …}}`, propiedades YAML y marcadores como `{count}` o
  `{name}` (no traducir el nombre de la interpolación).
- No traducir nombres propios, títulos de notas existentes, ids ni extensiones.
- Mantener las frases cortas: es una interfaz, no prosa.
- Los botones y etiquetas van en forma nominal o imperativa corta; el texto de
  ayuda puede ser una oración completa.
- Nunca dejar una traducción vacía: si no existe, se omite la clave.

## Coreano (ko)

- Orden SOV: el verbo va al final (`설정에서 연도를 선택합니다`).
- Partículas pegadas al sustantivo: `은/는` (tema), `이/가` (sujeto),
  `을/를` (objeto), `에/에서` (lugar/tiempo), `으로/로` (dirección), `의`
  (posesivo). Elegir la forma según haya consonante final o no.
- Registro cortés `해요체` para ayuda; forma nominal para botones
  (`Guardar` → `저장`, `Abrir nota` → `노트 열기`). Nunca `반말`.
- Sin plural salvo que haga falta: `2 tarjetas` → `카드 2장`.
- Contadores: `개` (cosas), `장` (tarjetas/hojas), `개월` (meses), `일` (días),
  `번` (veces), `명` (personas).
- Números sino-coreanos para cantidades y fechas (`일, 이, 삼, 사`).
- Verbos de UI frecuentes: `열기`, `닫기`, `저장`, `취소`, `삭제`, `추가`,
  `편집`, `검색`, `설정`, `보기`.

## Hindi (hi)

- Orden SOV: sujeto + objeto + verbo (`सेटिंग्स में वर्ष चुनें`).
- Postposiciones en lugar de preposiciones: `में` (en), `पर` (sobre),
  `से` (desde/por), `को` (a/para), `का/की/के` (de; concuerda con lo poseído),
  `तक` (hasta).
- Concordancia de género y número entre adjetivo y sustantivo
  (`अच्छा नोट`, `अच्छी तरह`, `अच्छे कार्ड`) y del verbo con el sujeto.
- Registro: imperativo cortés para botones (`सहेजें`, `खोलें`,
  `बंद करें`); sustantivo para etiquetas (`नोट`, `कार्ड`, `खोज`).
- Números arábigos para cantidades y fechas; no convertirlos a `देवनागरी`.
- Verbos de UI frecuentes: `खोलें` (abrir), `बंद करें` (cerrar), `सहेजें`
  (guardar), `रद्द करें` (cancelar), `हटाएँ` (borrar), `जोड़ें` (añadir),
  `संपादित करें` (editar), `खोजें` (buscar), `दिखाएँ` (mostrar).

## Chuleta de calificaciones y estados

| Español | Coreano | Hindi |
| :--- | :--- | :--- |
| Otra vez | 다시 | फिर से |
| Difícil | 어려움 | कठिन |
| Bien | 좋음 | अच्छा |
| Fácil | 쉬움 | आसान |
| Nueva | 새 카드 | नया |
| En aprendizaje | 학습 중 | सीखने में |
| Joven | 젊은 카드 | युवा |
| Madura | 성숙한 카드 | परिपक्व |
| Suspendida | 일시 중지됨 | निलंबित |
| Sanguijuela | 거머리 | जोंक |
