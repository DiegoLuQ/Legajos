# Sistema de Gestión y Consolidación de Legajos Documentales

Aplicación web interna para centralizar, optimizar, consolidar y enviar por correo los legajos documentales de **Colegio Macaya** y **Colegio Diego Portales**, reemplazando herramientas externas como iLovePDF.

## Requisitos
- Docker y Docker Compose (incluye **Node.js 20** + **Ghostscript** para compresión automática de PDFs).
- Instancia de **MySQL 8.0** externa/compartida (con la base de datos inicializada mediante `db/init.sql`).

## Inicio rápido con Docker (App en contenedor + MySQL externo)

1. Copiar variables de entorno:
   ```bash
   cp .env.example .env
   ```
   Ajustar `PORT`, `DOCKER_DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `JWT_SECRET` y las credenciales SMTP según tu entorno.
   - En **local (Windows/Mac/Linux)**, `DOCKER_DB_HOST=host.docker.internal` permite que el contenedor se conecte al MySQL instalado en tu equipo.
   - En **producción**, apunta `DOCKER_DB_HOST` a la IP o dominio de tu servidor MySQL compartido.

2. Asegúrate de que tu MySQL permita conexiones desde la red de Docker (en local/producción, usuario con acceso remoto o desde la subred Docker, no solo `localhost`).

3. Levantar la aplicación:
   ```bash
   docker compose up --build -d
   ```

4. Acceder en el navegador a:
   `http://localhost:3005` (o el `PORT` configurado en `.env`).

5. Credenciales iniciales por defecto (si no se modificaron en `.env`):
   - **Email:** `admin@colegios.cl`
   - **Contraseña:** `Admin1234!`

## Despliegue en Producción (`nginx-proxy` + `red_produccion`)

Para servidores con `nginx-proxy` y Let's Encrypt sobre la red externa `red_produccion`:

1. Completa en `.env` las variables de producción (`DOCKER_DB_HOST`, `DB_USER`, `DB_PASSWORD`, `JWT_SECRET`, `COOKIE_SECURE=true`, `VIRTUAL_HOST`, `LETSENCRYPT_HOST`, `LETSENCRYPT_EMAIL` y credenciales SMTP).
2. Levanta el contenedor con el archivo de producción:
   ```bash
   docker compose -f docker-compose.prod.yml up --build -d
   ```
3. **Importante en `nginx-proxy`:** asegúrate de configurar `client_max_body_size 200m;` (o similar) en la configuración de `nginx-proxy` / `vhost.d` para que permita subir múltiples PDFs de hasta 25 MB sin devolver error `413 Request Entity Too Large`.

## Respaldo en producción
La integridad del sistema depende tanto de la base de datos MySQL como de los archivos físicos en `./storage`. Se recomienda realizar respaldos conjuntos de ambos:
- Base de datos: `mysqldump -u root -p legajos_operaciones > backup.sql`
- Archivos físicos: respaldar la carpeta `./storage` en el mismo ciclo.
