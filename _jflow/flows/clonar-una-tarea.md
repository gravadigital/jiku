---
flow: clonar-una-tarea
requirements: [TAR-06, TAR-38, TAR-35, TAR-31, TAR-37, TAR-E19, TAR-01, TAR-30]
modules: [api.tasks, core.tasks]
---

# Clonar una tarea

Desde «Nueva tarea», alguien del equipo busca una tarea existente y la usa como punto de partida: el formulario se completa con sus datos y se crea una tarea nueva con el alta de siempre. No hay operación nueva (DEC-55).

| # | From → To | What happens | Operation / table | Rules |
|---|---|---|---|---|
| 1 | web | «Clonar otra tarea» abre el buscador; lo escrito busca tareas por texto en el título, de cualquier estado y proyecto, hasta 10 | `GET /objectives?search=…&limit=10` | TAR-38 |
| 2 | api.tasks | Lee las tareas con el rol de solo lectura y devuelve ID, título y proyecto de cada una | `objectives` | TAR-17 |
| 3 | web → api.tasks | Elegir una tarea lee su detalle y, si tiene requisito, el del requisito para saber si está cerrado | `GET /objectives/{id}`, `GET /requirements/{reqid}` | TAR-38, TAR-31 |
| 4 | web | Completa el formulario con título, proyecto, requisito, responsables en su orden, área, prioridad, visibilidad y la descripción sin `[file:N]` ni `![file:N]`; deja vacío lo que ya no se ofrece (proyecto que no está `activo` ni `analisis`, requisito `resuelto` o `cancelado`, personas que no se ofrecen); el inicio es el día actual en la **zona horaria del equipo** y la finalización estimada queda vacía. Si el formulario llegó desde un requisito, conserva su proyecto y su requisito | — | TAR-38, TAR-35, TAR-06, TAR-37 |
| 5 | web | Con una finalización estimada anterior al inicio, lo avisa en el campo y no manda nada | — | TAR-E19 |
| 6 | web → api.tasks → core.tasks | «Crear tarea» manda el alta en `backlog`; core la crea como cualquier otra | `POST /objectives` → `tasks.new`, `objectives`, `people_objectives` | TAR-01, TAR-06 |
| 7 | core | Confirma y publica `task.created`, con la fecha de inicio en la foto de la tarea | `JIKU_EVENTS` | TAR-30 |
