# Sistema de Gestión y Consolidación de Legajos Documentales

Aplicación web interna diseñada para centralizar, optimizar, ordenar y consolidar los **legajos documentales** (facturas, órdenes de compra, actas de entrega, cotizaciones, requerimientos, evidencias fotográficas y planificaciones) de **Colegio Macaya** y **Colegio Diego Portales**.

---

## 1. ¿Qué problema resuelve?

Antes de este sistema, el flujo diario requería enviar documentos por correo, descargarlos manualmente, subirlos a Google Drive y utilizar herramientas web externas (como **iLovePDF**) cada vez que se necesitaba anexar nueva documentación posterior a una actividad.

Este sistema resuelve ese flujo en un único lugar:
- **Reemplaza a iLovePDF:** permite subir múltiples PDFs e imágenes, optimizar su peso automáticamente y unirlos en un único PDF consolidado en el orden exacto elegido por el usuario.
- **Permite actualizaciones en el tiempo sin pérdida de calidad:** cuando días o semanas después llegan actas de entrega, planificaciones o fotos, se agregan al mismo legajo y el PDF consolidado se regenera limpio desde los documentos individuales.
- **Centraliza la consulta:** Operaciones y Contabilidad pueden buscar, previsualizar y descargar cualquier legajo o documento individual directamente desde la plataforma, sin depender de correos ni carpetas desordenadas.
- **Operación 100% determinista:** no utiliza Inteligencia Artificial; toda la clasificación y metadatos son controlados directamente por el usuario.

---

## 2. Roles y Control de Acceso

El sistema cuenta con autenticación segura (sesiones mediante JWT en cookies `HttpOnly`) y tres perfiles de usuario:

| Rol | Capacidades |
| :--- | :--- |
| **`admin`** | Acceso total: gestión de usuarios, colegios, proveedores, categorías de documentos y CRUD completo de legajos. |
| **`digitador`** | Crea y edita legajos, sube o elimina documentos, ordena y genera PDFs consolidados, cambia estados y gestiona proveedores y categorías. |
| **`lectura`** | Solo consulta: visualiza el dashboard, busca y filtra legajos, previsualiza PDFs/imágenes en pantalla y descarga tanto el legajo consolidado como documentos individuales. |

---

## 3. Funcionalidades Principales

### A. Dashboard Operativo
- Tarjetas de resumen (KPIs) con el total de legajos, conteo por estado (**Pendiente**, **En proceso**, **Completo**) y desglose por establecimiento (**Colegio Macaya** y **Colegio Diego Portales**).
- Listado rápido de los últimos 10 legajos creados o actualizados con acceso directo a sus documentos y descarga.

### B. Creación Rápida de Legajos
- Formulario ágil pensado para alto volumen diario:
  - **Colegio** (Macaya / Diego Portales).
  - **Proveedor** con buscador en tiempo real por nombre o RUT, más botón **`+ Nuevo Proveedor`** para crearlo en el momento sin perder el formulario.
  - **N° de Factura** (opcional), **Fecha**, **Estado** y **Observaciones**.

### C. Carga Múltiple, Categorización y Optimización Automática
- Zona de **Drag & Drop** para subir hasta **20 archivos por carga** (`.pdf`, `.jpg`, `.jpeg`, `.png`, máx. 25 MB cada uno).
- Asignación de categoría individual antes de subir (ej. *Factura*, *Orden de Compra*, *Acta de Entrega*, *Evidencia Fotográfica*, *Planificación*, etc.), agregando automáticamente un prefijo estandarizado al nombre del archivo.
- **Optimización automática en segundo plano:**
  - **Imágenes (JPG/PNG):** se corrige rotación EXIF, se redimensionan si superan `1600px` de ancho, se archivan en formato ligero **`.webp`** y se genera su página PDF tamaño Carta respetando la orientación (vertical u horizontal).
  - **PDFs:** se comprimen mediante **Ghostscript** (cuando está disponible en el entorno, como en Docker) conservando el original si el comprimido resulta más pesado.
- En la lista de documentos se muestra el ahorro de peso logrado (ej. `594.3 KB → 49.5 KB`), con botones para **Previsualizar**, **Descargar** o **Eliminar**.

### D. Consolidación de PDF ("Unir todo en Legajo PDF")
- Modal interactivo para definir el orden exacto de los documentos mediante **arrastrar y soltar (Drag & Drop)** o botones de **Subir / Bajar**.
- Genera un único PDF consolidado con nomenclatura estandarizada:
  `{PREFIJO_COLEGIO}_{PROVEEDOR}_{FACTURA_O_SF}_ID{LEGAJO_ID}.pdf`
- **Aviso de cambios pendientes:** si posteriormente se agrega o elimina un documento en un legajo ya consolidado, el sistema muestra una alerta de **"Re-unir"** para evitar que se descargue una versión desactualizada.
- Vista previa embebida del PDF consolidado directamente en pantalla y botón de descarga directa.

### E. Búsqueda, Filtros y Administración
- **Buscador paginado** por ID de legajo, N° de factura o nombre/RUT de proveedor, combinable con filtros por **Colegio**, **Estado** y **Rango de fechas**.
- **Módulos administrativos** para gestionar **Proveedores**, **Categorías de Documentos** (con prefijos editables y desactivación segura) y **Usuarios** (creación, edición, cambio de estado y restablecimiento de contraseña).

---

## 4. Seguridad y Arquitectura

- **Stack:** Node.js + Express, MySQL 8.0, HTML/CSS/JavaScript modular y Docker Compose.
- **Almacenamiento:** los metadatos residen en MySQL y los archivos físicos se guardan organizados por ID de legajo en disco (`/storage/legajos/{id}/`), sin almacenar binarios (`BLOB`) en la base de datos.
- **Medidas de seguridad implementadas:**
  - Validación real de archivos por **magic bytes** (PDF, JPG, PNG) además de extensión y MIME type.
  - Protección contra **Path Traversal** en toda lectura, descarga o eliminación de archivos.
  - Consultas SQL 100% parametrizadas (*prepared statements*).
  - Ejecución segura de Ghostscript mediante `execFile` sin interpolación de comandos.
  - Protección de login con límite de intentos (`rate-limit`), contraseñas hasheadas con `bcrypt`, cabeceras `helmet` y escape de contenido en interfaz contra XSS.

---

## 5. Proyección (Fase 2)

En el plan de evolución del sistema ([plan.md](file:///c:/SISSISTEMAS-PRUEBA/legajos-operaciones/plan.md)) queda contemplada una segunda etapa para integrar el **envío directo por correo electrónico a Finanzas/Contabilidad** vía SMTP desde cada legajo consolidado, con registro histórico de envíos.
