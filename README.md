# AguaConter

App gratuita para contar el agua que tomás. Funciona en el navegador del celular y se puede instalar en la pantalla de inicio.

- Cuentas con email y contraseña (Supabase Auth).
- Meta diaria personalizada según peso, edad, sexo, actividad y rutina de entrenamiento.
- El logo funciona como medidor: primero se completa el anillo y después se llena la gota.

## Estructura

- `index.html`: la app completa.
- `manifest.webmanifest` y `sw.js`: lo que la hace instalable.
- `icons/`: íconos de la app.
- `vendor/supabase.js`: cliente de Supabase (v2.119.2).

La clave de Supabase incluida es la clave pública (publishable). Los datos están protegidos con Row Level Security: cada persona solo puede leer y modificar los suyos.
