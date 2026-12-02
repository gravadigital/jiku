---
prefix: ACC
name: Ingreso y sesión
surfaces: [Gestor interno, Portal de clientes]
covers: Ingreso por el proveedor de identidad en el gestor y en el portal, quién entra a cada superficie, presentación de la identidad, duración y cierre de la sesión, autenticación de la api y espejo del usuario
entities: [Usuario]
last_requirement: ACC-19
last_failure: ACC-E10
---

# ACC — Ingreso y sesión

## Requirements
| ID | Requirement | Actor | Origin |
|---|---|---|---|
| ACC-01 | En el gestor interno, la pantalla de ingreso muestra «Bienvenido», «Gestión de proyectos, requisitos y horas del equipo. Entrá con tu cuenta para ver lo que tenés asignado.» y el botón «Iniciar sesión», que lleva al proveedor de identidad. Al volver, el gestor presenta la identidad ante la api y abre «Proyectos» | U-01, U-02 | initial |
| ACC-02 | En el portal de clientes, la pantalla de ingreso muestra «¡Bienvenido a OPUS!», «Seguí el avance de tu proyecto y conocé el estado de cada tarea al instante.» y el botón «Iniciar sesión» («Cargando...» mientras redirige), que lleva al proveedor de identidad. Al volver, el portal presenta la identidad ante la api y abre la lista de proyectos | U-03, U-02 | initial |
| ACC-03 | Los dos frontends ingresan con el flujo de código de autorización con PKCE contra el proveedor de identidad, pidiendo los roles del proyecto. Los roles de la sesión son las claves del claim de roles del proyecto que trae el token de identidad; el id de la persona es el `sub` del proveedor | — | initial |
| ACC-04 | La presentación de la identidad ante la api no registra nada: responde 200 con un cuerpo vacío a cualquier identidad autenticada | — | initial |
| ACC-05 | En el gestor interno, sin sesión cualquier pantalla redirige a la pantalla de ingreso; con sesión, la pantalla de ingreso redirige al inicio, y el inicio abre «Proyectos» | U-01, U-02 | initial |
| ACC-06 | El gestor interno deja entrar a cualquier identidad autenticada que no tenga el rol `external-user`, aunque no tenga ningún rol del proyecto. Los permisos por rol dentro del gestor los decide la api en cada operación | U-01, U-02 | initial |
| ACC-07 | En el gestor interno, una identidad con el rol `external-user`, sola o junto a otros roles, es enviada a «Acceso no autorizado»: «Tu cuenta no tiene permisos para acceder a esta aplicación.», con el botón «Cerrar sesión» | U-03 | initial |
| ACC-08 | El portal de clientes no corta por rol: deja entrar a cualquier identidad autenticada, también a las del equipo interno. Lo que cada una ve lo decide la api por rol y por permiso de proyecto | U-03, U-02, U-01 | initial |
| ACC-09 | En el portal, la sesión es válida mientras tenga un usuario identificado y su token de acceso no haya vencido; sin sesión válida cualquier pantalla redirige al ingreso, y con sesión válida el ingreso redirige al inicio, que abre la lista de proyectos | U-03, U-02 | initial |
| ACC-10 | La sesión del gestor interno dura como máximo 12 horas y termina antes si vence el token de acceso. No se renueva: al terminar hay que volver a ingresar | U-01, U-02 | initial |
| ACC-11 | La sesión del portal termina cuando vence el token de acceso. No se renueva: al terminar hay que volver a ingresar | U-03, U-02 | initial |
| ACC-12 | El portal muestra en la barra lateral las iniciales, el nombre y el email de la identidad, tomados del token de identidad o, si faltan, de la información de usuario del proveedor. El gestor interno no muestra la identidad | U-03, U-02 | initial |
| ACC-13 | «Cerrar sesión» (barra lateral del gestor, barra lateral y menú móvil del portal, «Acceso no autorizado» y portal sin proyectos) borra la sesión de la aplicación, termina la sesión de la persona en el proveedor de identidad y vuelve a la pantalla de ingreso de la misma aplicación; el próximo «Iniciar sesión» pide credenciales en el proveedor. La sesión ya abierta en el otro frontend sigue hasta su vencimiento | U-01, U-02, U-03 | #638 |
| ACC-14 | La barra lateral del gestor ofrece Actores, Proyectos, Requisitos (Reporte), Tareas (Por proyecto, Por responsable), Asignación de Tiempo, Horas Trabajadas (Carga, Visualización) y, solo si el módulo de documentación está instalado, Documentación; debajo, un bloque opcional de links externos definido por configuración | U-01, U-02 | initial |
| ACC-15 | La api exige un token de acceso como `Authorization: Bearer` en toda operación, salvo la lectura de documentos compartidos por link | — | initial |
| ACC-16 | La api valida la firma del token contra las claves públicas del proveedor de identidad, que el emisor sea el de la instancia configurada, que la audiencia incluya el proyecto del producto y que sea un token de acceso y no un token de identidad, en todo token, de persona o de máquina. Toma los roles solo del claim de roles de ese proyecto (sin ese claim, la identidad queda sin roles) y arma la identidad (id, nombre, usuario, email) solo con el token, sin consultar la base. Cada réplica guarda las claves en memoria y las vuelve a descargar, con una sola descarga por intento, ante una clave desconocida o cuando pasó la **vigencia de las claves en cache** desde la última descarga exitosa. Nunca lo hace antes de que pase el **intervalo mínimo entre descargas de claves** desde el intento anterior: una clave desconocida dentro del intervalo se rechaza sin descargar. Los pedidos que llegan mientras hay una descarga en curso esperan esa misma descarga | — | #688 |
| ACC-17 | En los dos frontends, la sesión que la aplicación entrega al navegador no incluye el token de acceso ni el token de identidad de la persona, y ninguna petición que sale del navegador los lleva, salvo el fin de sesión en el proveedor, que lleva el token de identidad en el cuerpo de un POST y nunca en la URL: quedan en la cookie cifrada de la sesión, y solo el servidor de cada frontend agrega el token de acceso a las llamadas a la api y pone el token de identidad en el fin de sesión. El navegador recibe de la sesión solo el id, el `sub`, los roles, el nombre y el email de la identidad, y el vencimiento | — | #638 |
| ACC-18 | Cada vez que una identidad se autentica en el bus, core crea o actualiza su usuario con el id del proveedor, nombre, usuario, email, roles y tipo (persona o servicio), reemplazando todos esos datos. Las identidades con rol `internal-app`, `core` o `docs` quedan como servicio y pueden no tener email | — | initial |
| ACC-19 | Cuando la api publica un comando en nombre de una persona, core crea o actualiza el usuario de esa persona con los datos del token: los roles siempre; nombre, usuario y email solo si vienen; al crearlo, lo que falte se completa con el email o, sin email, con el id. Una persona sin usuario guardado opera igual desde su primera pantalla | — | initial |

## Failure conditions
| ID | Condition | Result | Origin |
|---|---|---|---|
| ACC-E1 | Operación de la api sin token, o con un token mal firmado, vencido, firmado con una clave que el proveedor no publica, de otro emisor, sin la audiencia del proyecto o que no es un token de acceso (por ejemplo, el token de identidad de la persona) | 401 `unauthorized` «Unauthorized», sin decir el motivo; el log de la api registra el motivo | #688 |
| ACC-E2 | Operación de la api que chequea rol, llamada sin ninguno de los roles que admite | 403 `access_denied` «Access denied» | initial |
| ACC-E3 | La presentación de la identidad ante la api falla | Se ignora: el ingreso sigue y abre el inicio | initial |
| ACC-E4 | Pantalla del gestor o del portal pedida sin sesión, o con la sesión terminada | Redirige a la pantalla de ingreso | initial |
| ACC-E5 | La api rechaza con 401 una operación del gestor mientras la sesión sigue vigente | No redirige al ingreso: la pantalla muestra el error de la operación | initial |
| ACC-E6 | Comando publicado en nombre de una persona cuyos roles del token no autorizan ese comando (por ejemplo, un `user` sin rol `admin` que guarda la asignación semanal) | 403 `caller_not_authorized` «El caller no está autorizado a ejecutar este método» | #629 |
| ACC-E7 | La api arranca sin la dirección del proveedor de identidad, sin el emisor esperado o sin el id del proyecto configurados | No arranca, y el error nombra la variable que falta | #665 |
| ACC-E8 | La descarga de las claves del proveedor falla o no responde dentro de la **espera de la descarga de claves** | El token con una clave desconocida recibe 401 `unauthorized` «Unauthorized», y el log de la api registra el motivo. Las claves que había se conservan y siguen validando los tokens firmados con ellas, aunque haya pasado su vigencia. El próximo intento espera el intervalo mínimo | #635 |
| ACC-E9 | «Cerrar sesión» con una sesión que no tiene token de identidad (abierta antes de que se guardara) | Se borra la sesión de la aplicación y se pide el fin de sesión al proveedor identificando solo a la aplicación; si el proveedor pide confirmación, la persona la ve, y después vuelve a la pantalla de ingreso | #638 |
| ACC-E10 | El proveedor de identidad falla o no responde al cerrar sesión | La sesión de la aplicación ya quedó borrada: la persona ve el error del proveedor y, al volver a la aplicación, está en la pantalla de ingreso. La sesión en el proveedor puede seguir abierta | #638 |
