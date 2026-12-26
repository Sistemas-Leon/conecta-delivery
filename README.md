# Conecta Delivery

Aplicación web para conectar locales con repartidores. Los locales publican pedidos y los repartidores disponibles pueden aceptarlos y actualizar su estado.

## Funciones del MVP

- Registro e inicio de sesión con perfiles de local o repartidor.
- Publicación de pedidos con retiro, destino, ciudad, notas y pago ofrecido.
- Panel de pedidos con estados: disponible, aceptado, retirado, entregado y cancelado.
- Asignación atómica: un pedido disponible solo puede ser aceptado por un repartidor.
- Permisos por usuario aplicados en la base de datos con Row Level Security (RLS).

## Configuración de Supabase

1. Crea un proyecto en [Supabase](https://supabase.com/).
2. En **SQL Editor**, ejecuta `supabase/schema.sql`.
3. En **Authentication → URL Configuration**, agrega la URL de la app a **Redirect URLs** si vas a habilitar confirmación por correo.
4. Abre la app y completa la URL del proyecto y la clave pública `anon` / `publishable` en la pantalla de configuración. Se guardan en el navegador de ese dispositivo; no pongas la `service_role` key.
5. Para permitir pruebas sin confirmación de correo, desactiva **Authentication → Providers → Email → Confirm email**. Si la dejas activa, cada persona deberá confirmar su dirección antes de iniciar sesión.

También puedes configurar `window.APP_CONFIG` en `src/config.js` antes de publicar. La URL y la clave pública son aptas para el cliente cuando RLS está habilitado; nunca agregues una clave `service_role`.

## Ejecutar localmente

No requiere instalar dependencias. Desde la carpeta del proyecto:

```sh
python3 -m http.server 8000
```

Abre `http://localhost:8000`. Sin configurar Supabase, la app mostrará la pantalla de configuración.

## Publicación

El workflow `.github/workflows/deploy-pages.yml` publica automáticamente en GitHub Pages al actualizar `main`. Habilita Pages con **Settings → Pages → Build and deployment → Source: GitHub Actions** si aún no está activado. En cuentas gratuitas, Pages normalmente requiere que el repositorio sea público; no cambies la visibilidad sin confirmar que el código puede hacerse público.

Antes de invitar usuarios, configura la URL de la aplicación y la clave pública de Supabase. Agrega la dirección `https://<usuario>.github.io/<repositorio>/` a las URL permitidas de Supabase.

## Alcance inicial

Esta versión no procesa pagos, no verifica identidad y no implementa chat, notificaciones push ni seguimiento GPS. El monto del pedido es solo informativo. Antes de usarla con operaciones reales, configura confirmación de correo y revisa las políticas de acceso según el flujo comercial.
