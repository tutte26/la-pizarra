# Pruebas automáticas

`prueba-en-linea.py` abre la página en un navegador sin pantalla (Playwright + Chromium) contra un servidor
que imita a Supabase (`server.py` + `mock-supabase.js`: cuentas, permisos por filas iguales a `supabase/schema.sql`
y tiempo real). Recorre: crear la primera cuenta (administrador), restaurar un respaldo de la demostración,
registro de un anotador, dar acceso, anotar, ver el juego en vivo desde otra ventana, perder la señal y recuperarla,
recargar sin base de datos, intentar anotar sin permiso y quitar el acceso.

```
pip install playwright && python3 -m playwright install chromium
python3 tools/pruebas/prueba-en-linea.py            # usa la carpeta public/
```

Al final imprime los resultados y `errors []` si no hubo errores en la página.
