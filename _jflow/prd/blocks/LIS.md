---
prefix: LIS
name: Listados del gestor
surfaces: [Gestor interno]
covers: El comportamiento común de los listados del gestor (Proyectos, Requisitos, Tareas, Documentación y Actores): filtro rápido, panel «Filtros» con conteos, «Filtrando por», estado vacío, pie con paginación y filas por página, atajo al buscador y filtrar tocando una celda
entities: [Proyecto, Requisito, Tarea, Cliente, Persona]
last_requirement: LIS-11
last_failure: LIS-E1
---

# LIS — Listados del gestor

## Requirements
| ID | Requirement | Actor | Origin |
|---|---|---|---|
| LIS-01 | Proyectos, Requisitos y Tareas tienen una barra de listado con, de izquierda a derecha, el filtro rápido, el filtro clave con búsqueda (Actor en Proyectos, Proyecto en Requisitos y Tareas), el buscador, «Filtros» con la cantidad de grupos del panel en uso y el orden alineado a la derecha. En esas pantallas, en Actores y en Documentación, la tecla `/` lleva al buscador salvo que se esté escribiendo en un campo | U-01, U-02 | #786 |
| LIS-02 | Elegir un filtro rápido reemplaza los valores del panel, del filtro clave y de «Solo visibles para el cliente» por los suyos y deja vacío lo que no define; no toca el texto del buscador | U-01, U-02 | #786 |
| LIS-03 | Un filtro rápido está marcado (su nombre y su cantidad) solo mientras los filtros coinciden exactamente con los suyos; si cambia cualquier filtro, incluido el filtro clave, el botón dice «Filtro rápido» en estilo neutro, sin número, y los demás filtros quedan como estaban; si los filtros vuelven a coincidir, se marca solo otra vez. El texto del buscador no lo desmarca | U-01, U-02 | #786 |
| LIS-04 | Los filtros, la búsqueda, el orden, la página y el tamaño de página viven en la dirección de la pantalla: recargar, volver o abrir el enlace los conserva. Una pantalla abierta sin filtros en la dirección aplica su primer filtro rápido; abierta solo con su filtro clave (el proyecto, desde «Ver en Requisitos» o «Ver en Tareas» de un proyecto; el actor en Proyectos), aplica su primer filtro rápido más ese filtro clave, como REQ-25 para el actor | U-01, U-02 | #786 |
| LIS-05 | El menú del filtro rápido muestra en cada opción cuántos resultados daría con la búsqueda actual, y al pie «Cada filtro rápido completa varios filtros a la vez. Si después cambiás alguno, deja de estar marcado.» | U-01, U-02 | #786 |
| LIS-06 | El panel «Filtros» tiene un grupo de chips de selección múltiple por cada dimensión; varias opciones del mismo grupo suman resultados y grupos distintos se combinan. Cada chip muestra cuántos resultados habría con esa opción, con los filtros de los demás grupos, el filtro clave y la búsqueda actuales. Responsable es un combo con búsqueda, sin conteo | U-01, U-02 | #786 |
| LIS-07 | Con filtros aplicados, la línea «Filtrando por» muestra cada uno como una etiqueta con su nombre y sus valores, que se quita con su cruz, y «Limpiar», que quita todos los filtros (el botón queda en «Filtro rápido») y conserva la búsqueda | U-01, U-02 | #786 |
| LIS-08 | Un listado sin resultados con filtros o búsqueda muestra «Ningún proyecto coincide» / «Ningún requisito coincide» / «Ninguna tarea coincide» / «Ningún documento coincide» y «Limpiar filtros y búsqueda», que borra la búsqueda y aplica el filtro rápido por defecto (o quita todos los filtros si ya estaba aplicado y sin búsqueda) | U-01, U-02 | #786 |
| LIS-09 | Al pie de cada listado se ve «{desde}–{hasta} de {total} {proyectos, requisitos, tareas, documentos o actores}», el paginador y las filas por página 10, 25 o 50 (por defecto 25). Cambiar un filtro, la búsqueda, el orden o el tamaño vuelve a la primera página; una página que ya no existe (por ejemplo, de un enlace viejo) muestra la última | U-01, U-02 | #786 |
| LIS-10 | Tocar el actor de una fila de Proyectos, o el proyecto de una fila de Requisitos o Tareas, filtra el listado por él en el filtro clave; tocar el resto de la fila abre su detalle como hoy | U-01, U-02 | #786 |
| LIS-11 | En el combo Responsable la persona de quien ingresó (PER-02) aparece primera como «{Nombre} (yo)» y, elegida, la línea «Filtrando por» la muestra como «Yo». Si quien ingresó no tiene persona vinculada, «Asignados a mí» y «Asignadas a mí» no se ofrecen | U-01, U-02 | #786 |

## Failure conditions
| ID | Condition | Result | Origin |
|---|---|---|---|
| LIS-E1 | Falla la consulta de conteos de un listado | el listado y sus filtros funcionan igual; el menú del filtro rápido, el botón y los chips se muestran sin números | #786 |

## Examples
- LIS-02: con «Prioridad alta» marcado, elegir «En análisis» deja Estado: Análisis y quita Prioridad; el texto «login» del buscador queda.
- LIS-03: en Requisitos, «Asignados a mí» marcado y después Tipo: Funcionalidad en el panel → queda Responsable: yo más el tipo, y el botón dice «Filtro rápido».
- LIS-08: en Tareas con «Activas» y el texto «zzz» sin resultados, «Limpiar filtros y búsqueda» borra el texto y deja «Activas»; vacío otra vez con «Activas» y sin texto, quita todos los filtros.
- LIS-09: 32 requisitos de a 25: la página 2 dice «26–32 de 32 requisitos»; un enlace con la página 9 muestra la 2.
