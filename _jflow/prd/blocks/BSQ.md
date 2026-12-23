---
prefix: BSQ
name: Búsqueda global
surfaces: [Gestor interno]
covers: El campo de búsqueda de la barra superior del gestor, con el atajo ⌘K, que busca a la vez proyectos, requisitos, tareas, actores y documentos y lleva al detalle del resultado elegido
entities: [Proyecto, Requisito, Tarea, Cliente]
last_requirement: BSQ-12
last_failure: BSQ-E5
---

# BSQ — Búsqueda global

## Requirements
| ID | Requirement | Actor | Origin |
|---|---|---|---|
| BSQ-01 | La barra superior del gestor muestra el campo «Buscar proyectos, requisitos, tareas, actores o documentos» con el atajo ⌘K en macOS y «Ctrl K» en los demás sistemas. Un clic en el campo o el atajo, desde cualquier pantalla interna y aunque el foco esté en otro campo de texto, lo enfoca y abre el panel de resultados | U-01, U-02 | #787 |
| BSQ-02 | Con al menos 2 caracteres escritos (sin contar espacios al principio y al final), el panel muestra los resultados agrupados en «Proyectos», «Requisitos», «Tareas», «Actores» y «Documentos», en ese orden, hasta **resultados por grupo de la búsqueda global** por grupo; un grupo sin resultados no se muestra. Con menos, dice «Escribí al menos 2 caracteres para buscar». Mientras se escribe, el panel muestra solo los resultados del último texto, nunca los de uno anterior | U-01, U-02 | #787 |
| BSQ-03 | Un proyecto aparece si el texto está en su nombre o en su código, sin distinguir mayúsculas ni acentos, en cualquier estado. Cada resultado muestra nombre, código, actor y estado | U-01, U-02 | #787 |
| BSQ-04 | Un requisito aparece si el texto está en su título, sin distinguir mayúsculas ni acentos, o si el texto es un número, con o sin «#» delante, igual al del requisito; en cualquier estado y visibilidad. Cada resultado muestra «#{número}», título, proyecto y estado | U-01, U-02 | #787 |
| BSQ-05 | Una tarea aparece si el texto está en su título, sin distinguir mayúsculas ni acentos, o si el texto es un número, con o sin «#» delante, igual al de la tarea; en cualquier estado y visibilidad. Cada resultado muestra «#{número}», título, proyecto y estado | U-01, U-02 | #787 |
| BSQ-06 | En proyectos, requisitos y tareas va primero la coincidencia exacta (el número igual al texto, o el código del proyecto igual al texto sin distinguir mayúsculas); después los abiertos (proyectos `activo` o `analisis`; requisitos que no están `resuelto` ni `cancelado`; tareas `backlog`, `activo` o `en_revision`) antes que los cerrados, y dentro de cada uno el de fecha de alta más reciente primero | U-01, U-02 | #787 |
| BSQ-07 | El grupo «Documentos» muestra los resultados de la búsqueda de documentación (DOC-04) para el mismo texto, en el orden en que los devuelve el módulo, solo los que la persona puede leer (DOC-03), cada uno con su título y sus proyectos o actores relacionados. Se pide en paralelo con los demás grupos y no los demora | U-01, U-02 | #787 |
| BSQ-08 | Cuando un grupo tiene más resultados que **resultados por grupo de la búsqueda global**, su pie dice «Hay más resultados: escribí más para afinar la búsqueda» | U-01, U-02 | #787 |
| BSQ-09 | Cada resultado lleva al detalle de su proyecto, requisito, tarea, actor o documento, con un clic o con Enter sobre el resultado marcado; las flechas arriba y abajo recorren los resultados de todos los grupos. Abrir un resultado cierra el panel y vacía el campo; Esc o un clic afuera cierran el panel y dejan el texto. Si no hay resultados en ningún grupo, el panel dice «No encontramos nada para «{texto}».» | U-01, U-02 | #787 |
| BSQ-10 | La búsqueda global de la api exige rol `user` o `admin`, solo lee y busca en proyectos, requisitos, tareas y actores: los documentos los busca el gestor con la búsqueda de documentación | U-01, U-02 | #787 |
| BSQ-11 | Un actor aparece si el texto está en su nombre, sin distinguir mayúsculas ni acentos. Cada resultado muestra el nombre y la cantidad de proyectos del actor; los actores se ordenan con la coincidencia exacta del nombre primero y después por nombre (A–Z) | U-01, U-02 | #787 |
| BSQ-12 | Proyectos, requisitos, tareas y actores se encuentran aunque el texto y el dato difieran en acentos o mayúsculas: «diseno» encuentra «Diseño» y «COTIZACION» encuentra «cotización» | U-01, U-02 | #787 |

## Failure conditions
| ID | Condition | Result | Origin |
|---|---|---|---|
| BSQ-E1 | Búsqueda global de la api pedida sin rol `user` ni `admin` (por ejemplo, un `external-user` o una identidad sin roles) | 403 `access_denied` «Access denied», antes de validar los parámetros | #787 |
| BSQ-E2 | Búsqueda global de la api pedida sin texto o con menos de 2 caracteres (sin contar espacios al principio y al final) | 400 `invalid_fields` «Invalid field - {detalle}»; el gestor no la pide con menos de 2 | #787 |
| BSQ-E3 | La búsqueda global de la api falla o no responde | el panel muestra «No pudimos buscar. Probá de nuevo.» en lugar de los grupos de proyectos, requisitos, tareas y actores; el grupo «Documentos» se muestra igual si respondió | #787 |
| BSQ-E4 | El módulo de documentación está instalado pero no está disponible o no responde a tiempo (DOC-E2, DOC-E15) | el grupo «Documentos» dice «La documentación no está disponible en este momento.»; los demás grupos se muestran igual | #787 |
| BSQ-E5 | El módulo de documentación no está instalado | el campo dice «Buscar proyectos, requisitos, tareas o actores», el panel no tiene el grupo «Documentos» y el gestor no pide la búsqueda de documentos | #787 |

## Examples
- BSQ-04: «#812» y «812» encuentran el requisito 812 primero, y después los requisitos con «812» en el título.
- BSQ-06: con «web», el proyecto de código «WEB» (finalizado) va primero, después los proyectos activos o en análisis con «web» en el nombre y al final los cerrados.
- BSQ-12: «diseno» encuentra el proyecto «Rediseño del portal» y la tarea «Maquetar diseño».
