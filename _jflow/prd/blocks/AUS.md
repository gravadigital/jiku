---
prefix: AUS
name: Ausencias
surfaces: [Gestor interno]
covers: Registro, edición y borrado de ausencias por persona y día con su motivo y una nota opcional, el tope diario compartido con las horas trabajadas y la consulta y el reporte de ausencias
entities: [Ausencia, Horas trabajadas, Persona]
last_requirement: AUS-12
last_failure: AUS-E14
---

# AUS — Ausencias

## Requirements
| ID | Requirement | Actor | Origin |
|---|---|---|---|
| AUS-01 | Una persona del equipo registra una ausencia propia: fecha (`YYYY-MM-DD`), minutos (entero, mínimo 1) y motivo obligatorios. Si no indica la persona, se toma la Persona vinculada a su usuario. Responde 201 con el registro | U-02 | initial |
| AUS-02 | El administrador registra ausencias a nombre de cualquier persona (la elige en el selector «Persona» de la pantalla de carga) | U-01 | initial |
| AUS-03 | Los motivos son: Trámite (`tramite`), Cortes de servicios (`corte_servicios`), Vacaciones (`vacaciones`), Día no laborable (`dia_no_laborable`), Personal (`personal`), Médico (`medico`), Estudio (`estudio`), Enfermedad (`enfermedad`) y Otro (`otro`). Consultar la lista exige rol `user` o `admin` | — | #627 |
| AUS-04 | Tope diario compartido: las horas trabajadas más las ausencias ya registradas de la persona ese día, más la ausencia nueva o los minutos nuevos de la ausencia que se edita en lugar de los que tenía, no pueden superar 1440 minutos | — | #789 |
| AUS-05 | Las ausencias no tienen ventana de fechas: se registran para cualquier fecha, pasada o futura. La pantalla solo ofrece los días de su selector (HOR-08) | — | initial |
| AUS-06 | Una persona borra una ausencia propia, y el administrador la de cualquiera, siempre que el registro se haya creado en los últimos 10 días: el día actual o los 10 días previos en la **zona horaria del equipo** (cuenta la fecha de creación del registro, no la fecha de la ausencia) | U-01, U-02 | #708 |
| AUS-07 | Una identidad con rol `user` o `admin` consulta las ausencias de cualquier persona en un día, de la más reciente a la más antigua, con su motivo y su nota | — | #789 |
| AUS-08 | Una identidad con rol `user` o `admin` consulta el reporte de ausencias de cualquier persona en un rango de fechas: por día, el total de minutos y cada ausencia con su motivo, ordenado por fecha | — | #627 |
| AUS-09 | En la pantalla «Carga de horas» el «Modo de asistencia» alterna entre «Presente» y «Ausente»; en «Ausente» se elige el «Motivo de ausencia» y el tiempo con los mismos botones que las horas. Al registrar se avisa «Ausencia registrada exitosamente» y la pantalla vuelve a «Presente» | U-01, U-02 | #134 |
| AUS-10 | Las ausencias cuentan para el estado de carga de cada día (HOR-09) y se borran desde la lista del día con confirmación («Eliminar ausencia»), avisando «Ausencia eliminada» | U-01, U-02 | initial |
| AUS-11 | «Editar» en una ausencia de la lista la lleva al formulario en «Ausente», que pasa a «Editar carga del {día}» con su motivo, tiempo y nota; se cambian el motivo, el tiempo y la nota, no el día ni la persona. «Guardar cambios» guarda y avisa «Ausencia actualizada»; «Cancelar», elegir otro día o cambiar la persona vuelven a una carga nueva sin guardar. La edita la persona dueña o un administrador, si la ausencia se creó en los últimos 10 días (AUS-06), con el tope compartido sin contar los minutos que tenía (AUS-04). Si falla, se avisa el mensaje recibido y el formulario sigue en edición | U-01, U-02 | #789 |
| AUS-12 | Una ausencia lleva una nota opcional de hasta 500 caracteres, que se escribe en «Nota · opcional» del formulario, se guarda sin los espacios del principio y del final (vacía, sin nota) y se edita con la ausencia | U-01, U-02 | #789 |

## Failure conditions
| ID | Condition | Result | Origin |
|---|---|---|---|
| AUS-E1 | No se indicó la persona y el usuario no tiene una Persona vinculada | 400 `person_not_found` «No se encontró una persona vinculada al usuario autenticado» | initial |
| AUS-E2 | La persona indicada no existe | 400 `person_not_found` «Person not found» | initial |
| AUS-E3 | Alguien sin rol `admin` registra una ausencia a otra persona, o a una persona sin usuario vinculado | 403 `access_denied` «Solo podés cargar tus propias ausencias» | initial |
| AUS-E4 | La ausencia nueva o editada haría superar el tope diario compartido | 400 `daily_limit_exceeded` «Se superaría el máximo de 24 horas (1440 minutos). Minutos disponibles: {N}», con `remainingMinutes` = N | #789 |
| AUS-E5 | Falta la fecha, los minutos o el motivo, la fecha no tiene la forma `YYYY-MM-DD`, los minutos son menores que 1, el motivo no es uno de la lista o la nota supera 500 caracteres; en una edición, los minutos son menores que 1, el motivo no es uno de la lista o la nota supera 500 caracteres | 400 `invalid_fields` «Invalid field - {detalle}» | #789 |
| AUS-E6 | Se borra o edita una ausencia que no existe | 404 `unworked_time_not_found` «Registro de tiempo no trabajado no encontrado» | #789 |
| AUS-E7 | Se borra o edita una ausencia creada antes de los 10 días previos al día actual, en la **zona horaria del equipo** | 400 `deadline_exceeded` «Solo se pueden eliminar registros creados en los últimos 10 días» al borrar, «Solo se pueden editar registros creados en los últimos 10 días» al editar | #789 |
| AUS-E8 | Alguien sin rol `admin` borra o edita una ausencia de otra persona | 403 `access_denied` «Solo podés eliminar tus propios registros» al borrar, «Solo podés editar tus propios registros» al editar | #789 |
| AUS-E9 | Dos registros o ediciones simultáneos de la misma persona y día superan juntos el tope diario | Los dos se guardan: el tope se verifica antes de escribir y sin bloqueo | #789 |
| AUS-E10 | Falla inesperada al leer ausencias, sus motivos o el reporte, o al ejecutar el registro, la edición o el borrado en core (por ejemplo, la base no responde) | 500 `internal_error` «Internal error» | #789 |
| AUS-E11 | Registro, edición o borrado de una ausencia sin respuesta de core: nadie atiende el comando, o la respuesta no llega a tiempo | 503 `service_unavailable` «El servicio no está disponible en este momento» (no se hizo); 504 `gateway_timeout` «La operación tardó demasiado» (pudo haberse hecho) | #789 |
| AUS-E12 | La lista o el reporte de ausencias se piden sin `personId` (entero mayor que 0), o sin sus fechas (`date`, o `dateFrom` y `dateTo`) con la forma `YYYY-MM-DD` | 400 `invalid_fields` «Invalid field - {detalle}» | initial |
| AUS-E13 | Lista de motivos, ausencias de un día o reporte de ausencias pedidos sin rol `user` ni `admin` (por ejemplo, un `external-user` o una identidad sin roles) | 403 `access_denied` «Access denied», antes de validar los parámetros | #627 |
| AUS-E14 | Registrar, editar o borrar una ausencia sin rol `user` ni `admin` (por ejemplo, un `external-user` o una identidad sin roles) | 403 `access_denied` «Access denied», antes de validar el cuerpo o buscar la ausencia | #789 |

## Examples
- AUS-04: la persona tiene 900 minutos trabajados y 300 de ausencia el 2026-11-20; registrar otra ausencia de 300 responde AUS-E4 con «Minutos disponibles: 240».
- AUS-05: el 2026-11-27 se puede registrar una ausencia por `vacaciones` para el 2026-12-15 (por la api; la pantalla no ofrece ese día).
- AUS-06: una ausencia del 2026-10-01 registrada el 2026-11-20 se puede borrar hasta el 2026-11-30; una ausencia del 2026-11-26 registrada el 2026-11-10 ya no se puede borrar (AUS-E7).
