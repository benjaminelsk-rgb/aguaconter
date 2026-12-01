# AguaConter

Creada por **Benjamin Elaskar**.

App gratuita para contar el agua que tomás. Funciona en el navegador del celular y se puede instalar en la pantalla de inicio.

- Cuentas con email y contraseña (Supabase Auth).
- Meta diaria personalizada según peso, edad, sexo, actividad y rutina de entrenamiento.
- El logo funciona como medidor: primero se completa el anillo y después se llena la gota.
- Otras bebidas (mate, té, café, jugo, leche, gaseosa y más), cada una con su porcentaje de hidratación.
- Clima automático: según la sensación térmica máxima del día en tu ciudad (Open-Meteo), la meta sube o baja.
- Pestañas Hoy, Historial, Logros y Ajustes.
- Funciona sin conexión: guarda en el celular y sincroniza al volver internet.
- La meta de cada día queda guardada, así el historial y las rachas no cambian si editás tus datos.
- Sumar en otro horario (hasta 7 días atrás) y deshacer al borrar.
- Rachas y logros: días seguidos cumpliendo la meta y 11 logros para desbloquear.
- Festejo al cumplir la meta del día.
- "Entrené hoy": sumar un entrenamiento fuera de la rutina, que sube la meta solo ese día.
- Mis recipientes: tu termo, botella o taza con su tamaño y bebida, para sumarlos de un toque.
- Historial completo: calendario mensual, promedio, días con la meta cumplida, mejor día y bebidas más tomadas.
- Accesos rápidos desde el ícono (Android): sumar vaso, sumar botella, ver historial.
- Recordatorios con la app cerrada (notificaciones push), enviados por la función `recordatorios` de Supabase cada 15 minutos.

## Estructura

- `index.html`: la app completa.
- `manifest.webmanifest` y `sw.js`: lo que la hace instalable.
- `icons/`: íconos de la app.
- `vendor/supabase.js`: cliente de Supabase (v2.119.2).

La clave de Supabase incluida es la clave pública (publishable). Los datos están protegidos con Row Level Security: cada persona solo puede leer y modificar los suyos.
