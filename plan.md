# Especificación Técnica: Sistema de Gestión y Consolidación de Legajos Documentales

## 1. Contexto y Objetivo del Proyecto
Construir una aplicación web interna para gestionar, optimizar, categorizar y consolidar **legajos documentales** (facturas, órdenes de compra, actas de entrega, evidencias fotográficas, etc.) correspondientes a dos establecimientos educacionales:
- **Colegio Macaya**
- **Colegio Diego Portales**

### Propósito del sistema
- Centralizar y respaldar los documentos escaneados y evidencias de cada legajo.
- **Reemplazar herramientas externas como iLovePDF**: permitir subir documentos individuales (PDF e imágenes), optimizarlos en peso y unirlos en un único PDF consolidado en el orden definido por el usuario.
- Permitir actualizar legajos en el tiempo (un legajo se crea inicialmente para Finanzas y días/semanas después se complementa con actas de entrega, planificaciones y evidencias fotográficas, regenerando el PDF consolidado sin pérdida de calidad).
- Servir como repositorio de consulta directa para usuarios con rol de **Solo Lectura** (Operaciones/Contabilidad), evitando que deban buscar archivos en correos o Google Drive.
- **Restricción explícita:** El sistema **NO debe incorporar Inteligencia Artificial**. Todo el registro de metadatos y categorización es determinista y manual por parte del usuario.

---

## 2. Stack Tecnológico Obligatorio
- **Backend:** Node.js (v20 LTS) + Express.js
- **Base de Datos:** MySQL 8.0 (usando `mysql2/promise` con consultas parametrizadas)
- **Frontend:** HTML5, CSS3 (diseño moderno y responsive, sin frameworks CSS pesados innecesarios), JavaScript Vanilla (ES6+ modular)
- **Autenticación:** JWT (JSON Web Tokens) + `bcrypt` para contraseñas
- **Procesamiento de Archivos:**
  - `multer` para recepción de archivos multipart
  - `sharp` para optimización de imágenes (JPG/PNG $\rightarrow$ WebP)
  - `pdf-lib` para ensamblaje/unión de PDFs y conversión de imágenes a páginas PDF
  - **Ghostscript (`gs`)** instalado en el contenedor Docker para compresión/optimización de archivos PDF
- **Infraestructura:** Docker y Docker Compose (contenedor `app` + contenedor `db` + volúmenes persistentes)

---

## 3. Roles de Usuario y Control de Acceso (RBAC)
El sistema debe implementar autenticación mediante JWT (almacenado en cookie `HttpOnly`, `SameSite=Lax` para permitir previsualizaciones en `<iframe>` y descargas seguras sin exponer el token en la URL ni en `localStorage`).

1. **`admin`**: Acceso total (gestión de usuarios, categorías de documentos, proveedores, colegios y CRUD completo de legajos).
2. **`digitador`**: Puede crear, editar, subir/eliminar documentos, unir PDFs, cambiar estados de legajos, descargar archivos, gestionar proveedores y gestionar categorías de documentos.
3. **`lectura`**: Solo puede visualizar el dashboard, buscar/filtrar legajos, previsualizar PDFs y descargar tanto el legajo consolidado como los documentos individuales. No ve botones de crear, editar, eliminar ni subir archivos (y las rutas del backend deben bloquear cualquier intento con HTTP `403 Forbidden`).

---

## 4. Modelo de Datos (MySQL)
Crear scripts de inicialización automática (`init.sql`) con el esquema y seeds fijos (`colegios`, `categorias_documentos`). La creación del usuario `admin` inicial debe realizarse desde el arranque de Node.js (`seed.js` / inicio de `server.js`) si la tabla `usuarios` está vacía, usando `bcrypt` y las variables `DEFAULT_ADMIN_EMAIL` / `DEFAULT_ADMIN_PASSWORD`.

### `usuarios`
- `id` (INT PK AUTO_INCREMENT)
- `nombre` (VARCHAR(120) NOT NULL)
- `email` (VARCHAR(150) UNIQUE NOT NULL)
- `password_hash` (VARCHAR(255) NOT NULL)
- `rol` (ENUM('admin', 'digitador', 'lectura') NOT NULL DEFAULT 'digitador')
- `activo` (BOOLEAN DEFAULT TRUE)
- `created_at`, `updated_at` (TIMESTAMP)

### `colegios`
- `id` (INT PK AUTO_INCREMENT)
- `nombre` (VARCHAR(100) NOT NULL UNIQUE)
- `prefijo` (VARCHAR(30) NOT NULL UNIQUE) — Ej: `MACAYA`, `DIEGO_PORTALES`
- **Seed obligatorio:**
  1. `Colegio Macaya` (`MACAYA`)
  2. `Colegio Diego Portales` (`DIEGO_PORTALES`)

### `proveedores`
- `id` (INT PK AUTO_INCREMENT)
- `nombre` (VARCHAR(150) NOT NULL)
- `rut` (VARCHAR(20) NULL UNIQUE) — Normalizar strings vacíos `""` a `NULL` antes de guardar para evitar colisiones de índice único
- `telefono` (VARCHAR(30) NULL)
- `email` (VARCHAR(150) NULL)
- `activo` (BOOLEAN DEFAULT TRUE) — Si se desactiva, se oculta en "Nuevo Legajo" pero sigue visible en legajos históricos
- `created_at`, `updated_at` (TIMESTAMP)

### `categorias_documentos`
Tabla administrable desde la interfaz para asignar prefijos automáticos a cada archivo subido:
- `id` (INT PK AUTO_INCREMENT)
- `nombre` (VARCHAR(100) NOT NULL UNIQUE)
- `prefijo` (VARCHAR(50) NOT NULL UNIQUE) — Formato snake_case sin tildes ni espacios
- `activo` (BOOLEAN DEFAULT TRUE)
- `created_at` (TIMESTAMP)
- **Seed inicial sugerido:**
  - `Factura` (`factura`)
  - `Orden de Compra` (`orden_de_compra`)
  - `Acta de Entrega` (`acta_entrega`)
  - `Cotización` (`cotizacion`)
  - `Requerimiento` (`requerimiento`)
  - `Evidencia Fotográfica` (`evidencia_fotografica`)
  - `Planificación` (`planificacion`)
  - `Otro Documento` (`otro`)

### `legajos`
- `id` (INT PK AUTO_INCREMENT)
- `colegio_id` (INT FK $\rightarrow$ `colegios.id` NOT NULL)
- `proveedor_id` (INT FK $\rightarrow$ `proveedores.id` NOT NULL)
- `usuario_id` (INT FK $\rightarrow$ `usuarios.id` NOT NULL) — Quién digitó el legajo
- `numero_factura` (VARCHAR(60) NULL) — Opcional
- `fecha` (DATE NOT NULL)
- `estado` (ENUM('pendiente', 'en_proceso', 'completo') NOT NULL DEFAULT 'pendiente')
- `observaciones` (TEXT NULL)
- `archivo_consolidado_nombre` (VARCHAR(255) NULL)
- `archivo_consolidado_ruta` (VARCHAR(500) NULL)
- `consolidado_peso_bytes` (BIGINT NULL)
- `consolidado_updated_at` (TIMESTAMP NULL)
- `consolidado_desactualizado` (BOOLEAN NOT NULL DEFAULT FALSE) — Se marca `TRUE` al subir o eliminar documentos cuando ya existe un consolidado previo, y vuelve a `FALSE` al re-unir
- `created_at`, `updated_at` (TIMESTAMP)
- **Índices recomendados:** `(colegio_id, estado, fecha)` y `(numero_factura)` para optimizar búsquedas y paginación.

### `documentos`
- `id` (INT PK AUTO_INCREMENT)
- `legajo_id` (INT FK $\rightarrow$ `legajos.id` ON DELETE CASCADE NOT NULL)
- `categoria_id` (INT FK $\rightarrow$ `categorias_documentos.id` NOT NULL)
- `nombre_original` (VARCHAR(255) NOT NULL)
- `nombre_archivo_prefijado` (VARCHAR(255) NOT NULL) — Ej: `factura_001_documento.pdf`
- `tipo_original` (ENUM('pdf', 'imagen') NOT NULL)
- `ruta_archivo_optimizado` (VARCHAR(500) NOT NULL) — `.webp` si fue imagen, `.pdf` optimizado si fue PDF
- `ruta_pdf_para_union` (VARCHAR(500) NOT NULL) — Siempre apunta a un `.pdf` optimizado listo para el merge
- `peso_original_bytes` (BIGINT NOT NULL)
- `peso_optimizado_bytes` (BIGINT NOT NULL)
- `orden` (INT NOT NULL DEFAULT 0)
- `subido_por` (INT FK $\rightarrow$ `usuarios.id` NOT NULL)
- `created_at` (TIMESTAMP)

> **Regla de almacenamiento:** NUNCA guardar archivos como `BLOB` en MySQL. Almacenar archivos físicos en un volumen persistente de Docker bajo `/app/storage/legajos/{legajo_id}/` (subcarpetas `/docs/` y `/consolidado/`).

---

## 5. Flujo Funcional y Experiencia de Usuario (UX para Alto Volumen)
El sistema debe estar optimizado para digitar hasta **30 legajos diarios** con la menor cantidad de clics posible.

### Paso 0: Inicio de Sesión y Dashboard
- Pantalla de Login limpia (email y contraseña).
- **Layout principal:** Sidebar colapsable (responsive para móvil/tablet) + barra superior con nombre de usuario, rol y botón de cerrar sesión.
- **Menú del Sidebar:**
  - Dashboard
  - Legajos
  - Nuevo Legajo *(solo admin/digitador)*
  - Proveedores
  - Categorías de Documentos *(solo admin/digitador)*
  - Usuarios *(solo admin)*
- **Dashboard:**
  - Tarjetas de resumen (KPIs): Total Legajos, Pendientes, En Proceso, Completos, y conteo desglosado por **Colegio Macaya** y **Colegio Diego Portales**.
  - Tabla rápida con los últimos 10 legajos creados/actualizados y acceso directo a sus acciones.

### Paso 1: Creación de Nuevo Legajo
Formulario rápido con:
- **Colegio** (Selector obligatorio: Colegio Macaya / Colegio Diego Portales).
- **Proveedor** (Selector con buscador/autocompletado en tiempo real + botón **`+ Nuevo Proveedor`** que abre un modal rápido para crear el proveedor sin perder el formulario actual).
- **N° de Factura** (Campo de texto opcional).
- **Fecha** (Date picker, por defecto la fecha actual).
- **Estado** (Selector: `Pendiente`, `En proceso`, `Completo`; por defecto `Pendiente`).
- **Observaciones** (Opcional).
- Usuario digitador y fecha/hora de registro se guardan automáticamente desde la sesión JWT.
- Al guardar, redirige inmediatamente a la pantalla de **Gestión de Documentos del Legajo (Paso 2)**.

### Paso 2: Subida Múltiple, Categorización y Optimización de Documentos
- Muestra la cabecera con los datos del legajo (ID, Colegio, Proveedor, N° Factura, Estado editable rápidamente desde un badge/select).
- **Zona de Drag & Drop (Subida múltiple):**
  - Permite arrastrar o seleccionar múltiples archivos a la vez (`.pdf`, `.jpg`, `.jpeg`, `.png`).
  - Antes de subir, muestra una cola visual con cada archivo seleccionado y un `<select>` al lado de cada uno para asignar su **Categoría** (ej. Factura, Orden de Compra, Evidencia Fotográfica, etc.) y un botón único **"Subir y Optimizar Archivos"**.
- **Pipeline de Procesamiento en Backend (por cada archivo):**
  - Procesar los archivos de la cola con **concurrencia limitada** (máx. 2–3 archivos en paralelo) para evitar saturar CPU/RAM del contenedor ante cargas de 20 archivos.
  - El archivo recibe automáticamente el prefijo de su categoría (`{prefijo}_{timestamp}_{nombre_sanitizado}`).
  - **Si es Imagen (`.jpg`, `.jpeg`, `.png`):**
    1. Usar `sharp`: aplicar `.rotate()` (auto-orientación EXIF), redimensionar si excede `1600px` de ancho manteniendo proporción (`withoutEnlargement: true`), y comprimir guardando la versión archivada en formato **`.webp`** (calidad ~78-80).
    2. Generar su versión lista para unión en **`.pdf`**: convertir el WebP optimizado a un buffer JPEG de alta eficiencia mediante `sharp` e incrustarlo centrado y ajustado en una página tamaño Carta/A4 usando `pdf-lib`, respetando la orientación de la imagen (vertical u horizontal según sus dimensiones) *(nota técnica: `pdf-lib` incrusta nativamente JPEG/PNG, por lo que pasar de WebP optimizado a buffer JPEG en memoria evita errores de formato y garantiza un PDF liviano)*.
  - **Si es PDF (`.pdf`):**
    1. Comprimir/optimizar usando **Ghostscript (`gs`)** con parámetros equilibrados para escaneos legibles (`-dPDFSETTINGS=/ebook`, 150 DPI, compresión de imágenes) y un **timeout** (ej. 45–60 s) para evitar procesos colgados, conservando el original solo si el comprimido resultara más pesado o fallara.
- **Lista de Documentos Subidos:**
  - Muestra categoría (badge), nombre con prefijo, tipo (PDF/Imagen), ahorro de peso (ej. `3.4 MB → 420 KB`), botón **Ver/Previsualizar**, botón **Descargar individual** y botón **Eliminar** *(admin/digitador)*.

### Paso 3: Consolidación ("Unir Todo"), Ordenamiento y Vista Previa
- Botón principal destacado: **"Unir todo en Legajo PDF"**.
- Al hacer clic se abre un **Modal de Ordenamiento**:
  - Lista todos los documentos actuales del legajo.
  - Permite reordenarlos fácilmente mediante **Drag & Drop** y botones de **Subir / Bajar** (para compatibilidad táctil/móvil).
  - Al confirmar **"Generar Legajo Consolidado"**:
    1. Guarda el nuevo `orden` de cada documento en MySQL.
    2. Toma todos los `ruta_pdf_para_union` en el orden exacto elegido y los une con `pdf-lib`.
    3. **Regla de calidad:** Siempre reconstruye el PDF consolidado desde los documentos individuales (nunca re-uniendo sobre el consolidado anterior), evitando doble compresión cuando se agregan actas o fotos días después.
    4. Guarda el archivo final con nomenclatura estandarizada:
       `{PREFIJO_COLEGIO}_{PROVEEDOR_SANITIZADO}_{NUM_FACTURA_O_SF}_ID{LEGAJO_ID}.pdf`
       *(Ejemplo: `MACAYA_LIBRERIA_CENTRAL_FAC12345_ID42.pdf` o `DIEGO_PORTALES_TRANSPORTES_SUR_SF_ID43.pdf`)*
- Una vez terminado:
  - Muestra una **vista previa embebida del PDF consolidado** (`<iframe>` o visor nativo) con su peso final.
  - Muestra botones claros para **"Descargar Legajo Completo"** y acceso a descargar cada documento individualmente.

### Paso 4: Tabla de Búsqueda y Gestión de Legajos
- **Barra de Filtros (consulta al servidor con paginación):**
  - Buscador general (por ID de legajo, N° de Factura o Nombre/RUT de Proveedor).
  - Filtro por **Colegio** (Todos / Macaya / Diego Portales).
  - Filtro por **Estado** (`Todos`, `Pendiente`, `En proceso`, `Completo`).
  - Filtro por **Rango de Fechas** (Desde - Hasta).
- **Columnas de la tabla:**
  - `ID` | `Fecha` | `Colegio` | `Proveedor` | `N° Factura` | `Estado` (badge de color) | `Docs` (cantidad) | `Digitado por` | `Acciones`
- **Acciones por fila:**
  - **Descargar Legajo** (descarga el PDF consolidado; si aún no se ha unido, botón deshabilitado con tooltip informativo; si `consolidado_desactualizado` es `TRUE`, mostrar badge/aviso *"Cambios pendientes de re-unir"*).
  - **Ver Documentos** (abre la vista del legajo con lista de archivos, descargas individuales y vista previa del consolidado).
  - **Editar** *(solo admin/digitador)*: permite editar metadatos, cambiar estado, agregar/quitar documentos y volver a unir el legajo.
  - **Eliminar** *(solo admin/digitador)*: modal de confirmación que borra el registro en BD y elimina físicamente la carpeta `/app/storage/legajos/{id}/` del disco.

### Módulos Administrativos Adicionales
- **Gestión de Categorías de Documentos:** CRUD para crear, editar o desactivar categorías y sus prefijos (impidiendo eliminar categorías que ya tengan documentos asociados; solo desactivar).
- **Gestión de Proveedores:** CRUD con buscador.
- **Gestión de Usuarios (solo Admin):** Crear usuarios, asignar rol (`admin`, `digitador`, `lectura`), activar/desactivar y restablecer contraseña.

---

## 6. Requisitos de Seguridad Obligatorios
El agente debe implementar estrictamente las siguientes medidas:
1. **Prevención de Inyección de Comandos (Crítico):** Al invocar Ghostscript (`gs`) desde Node.js, **NUNCA** usar `child_process.exec` con concatenación de strings. Usar exclusivamente `child_process.execFile('gs', [...args])` o `spawn` con arreglo de argumentos y rutas validadas.
2. **Prevención de SQL Injection:** 100% de las consultas a MySQL deben usar *prepared statements* (`pool.execute(sql, params)`).
3. **Prevención de Path Traversal:** Toda lectura, descarga o eliminación de archivos debe validar que la ruta resuelta (`path.resolve`) pertenezca estrictamente al directorio base `/app/storage/legajos/`.
4. **Validación estricta de archivos subidos:**
   - Limitar tamaño máximo por archivo (ej. `25 MB`) y máximo de archivos por carga (ej. `20`).
   - Validar extensión, MIME type y **magic bytes** (firma binaria del archivo para asegurar que un `.pdf`, `.jpg` o `.png` sea realmente ese tipo de archivo).
   - Sanitizar estrictamente nombres de archivo eliminando caracteres especiales, espacios y rutas relativas.
5. **Protección de Autenticación y API:**
   - Contraseñas hasheadas con `bcrypt` (mínimo 10 salt rounds).
   - `helmet` configurado (permitiendo `frame-ancestors 'self'` para la vista previa de PDFs en `<iframe>`).
   - `express-rate-limit` en `/api/auth/login` (ej. máx. 10 intentos cada 15 minutos por IP).
   - Validar roles en middleware de backend en absolutamente todos los endpoints protegidos.
   - Sanitizar/escapar todo contenido dinámico renderizado en el frontend (evitar `innerHTML` con datos de usuario sin escapar para prevenir XSS).
6. **Manejo de Errores:** No filtrar stack traces ni detalles de MySQL en respuestas HTTP de producción.

---

## 7. Diseño Visual y Responsive
- Interfaz moderna, limpia y profesional (estilo panel administrativo corporativo en tonos neutros/azules con indicadores de color claros para los estados):
  - `Pendiente`: Ámbar / Amarillo
  - `En proceso`: Azul
  - `Completo`: Verde esmeralda
- Totalmente **responsive** (escritorio, tablet y móvil):
  - Sidebar deslizable tipo drawer en pantallas `< 768px`.
  - Tablas con contenedor scrollable horizontal y botones táctiles bien espaciados.
- **Feedback visual claro:**
  - Notificaciones tipo *Toast* para éxitos y errores.
  - Indicadores de carga (*spinners* / barras de progreso) durante la subida, optimización de PDFs/imágenes y consolidación del legajo.

---

## 8. Estructura del Proyecto y Docker Compose

```text
/
├── docker-compose.yml
├── .env.example
├── db/
│   └── init.sql                 # Esquema MySQL + Seeds (colegios, categorías, admin inicial)
├── app/
│   ├── Dockerfile               # node:20-bookworm-slim + Ghostscript + dependencias para Sharp
│   ├── package.json
│   ├── src/
│   │   ├── server.js
│   │   ├── config/              # db.js, env.js, multer.js
│   │   ├── middlewares/         # auth.js, roles.js, errorHandler.js
│   │   ├── services/            # pdfService.js (gs + pdf-lib), imageService.js (sharp), storageService.js
│   │   ├── controllers/         # auth, legajos, documentos, proveedores, categorias, usuarios, dashboard
│   │   ├── routes/              # Rutas REST bajo /api/*
│   │   └── utils/               # sanitize.js, magicBytes.js
│   └── public/                  # Frontend estático servido por Express
│       ├── index.html           # App SPA o vistas limpias
│       ├── login.html
│       ├── css/
│       └── js/
└── storage/                     # Volumen persistente montado en /app/storage
```

### Requisitos de Docker
- `docker-compose.yml` con servicios `db` (MySQL 8.0 con `healthcheck`) y `app` (`depends_on` con condición `service_healthy`).
- Imagen base recomendada para `app`: `node:20-bookworm-slim` (mayor estabilidad con binarios nativos de `sharp` y `ghostscript` vía `apt-get`).
- Volúmenes nombrados o bind mounts para persistir datos de MySQL (`mysql_data`) y archivos de legajos (`./storage:/app/storage`).
- Archivo `.env.example` documentado con variables: `PORT`, `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `DEFAULT_ADMIN_EMAIL`, `DEFAULT_ADMIN_PASSWORD`.
- Incluir un `README.md` con instrucciones claras para levantar el entorno con `docker compose up --build -d`, credenciales iniciales de prueba y recomendación de respaldo conjunto (`mysqldump` + carpeta `./storage`).

---

## 9. Roadmap Futuro (Fase 2): Integración de Correo Electrónico
Esta funcionalidad queda **fuera del alcance de la Fase 1** (para no retrasar la salida a producción del repositorio y reemplazo de iLovePDF), pero se deja especificada para una segunda etapa:

### Objetivo
Evitar que el digitador deba descargar el PDF consolidado y enviarlo manualmente por correo a Finanzas/Contabilidad, cerrando el circuito completo dentro de la plataforma.

### Alcance funcional propuesto
- **Configuración SMTP / Correo Institucional:** Variables de entorno (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `FINANZAS_EMAIL_DEFAULT`) utilizando `nodemailer`.
- **Envío directo desde el Legajo:**
  - Botón **"Enviar a Finanzas"** (visible para `admin` y `digitador` cuando el legajo tenga un PDF consolidado actualizado).
  - Modal prellenado con: destinatario(s) por defecto (Finanzas/Contabilidad, con opción de CC), asunto estandarizado (`[Legajo #{id}] {Colegio} - {Proveedor} - Factura {N°}`), cuerpo breve con observaciones y opción de adjuntar el **PDF consolidado** (o enviar enlace interno si el archivo supera el límite de tamaño del servidor de correo, ej. > 15 MB).
- **Trazabilidad (`envios_correo`):**
  - Nueva tabla `envios_correo` (`id`, `legajo_id`, `usuario_id`, `destinatarios`, `asunto`, `estado_envio`, `error_detalle`, `created_at`) para auditar qué legajos ya fueron enviados a Finanzas, en qué fecha y por quién, mostrando un indicador *"Enviado a Finanzas"* en el listado principal.