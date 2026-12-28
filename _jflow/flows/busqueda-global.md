---
flow: busqueda-global
requirements: [BSQ-01, BSQ-02, BSQ-03, BSQ-04, BSQ-05, BSQ-06, BSQ-07, BSQ-08, BSQ-09, BSQ-10, BSQ-11, BSQ-12, BSQ-E3, BSQ-E4, BSQ-E5]
modules: [api.search, api.docs, core.projects, core.requirements, core.tasks, core.clients]
---

# Búsqueda global

La persona escribe en el campo de la barra superior del gestor; el gestor pide en paralelo la búsqueda global de la api y, con el módulo de documentación instalado, la búsqueda de documentos, y muestra cada grupo a medida que llega.

| # | From → To | What happens | Operation / table | Rules |
|---|---|---|---|---|
| 1 | persona → web | Escribe en el campo o lo abre con ⌘K / Ctrl K; con menos de 2 caracteres el panel lo pide y no se busca nada | — | BSQ-01, BSQ-02 |
| 2 | web → web | Cuando el texto deja de cambiar, el navegador pide las dos búsquedas a la vez a los route handlers del gestor; la de documentos, solo si `GET /modules` dice que el módulo está instalado | `GET /api/search?q` y `GET /api/search/documents?q` (route handlers de `web`) | BSQ-02, BSQ-07, BSQ-E5 |
| 3 | web → api.search | Pide la búsqueda global con el token de la persona; la api exige rol `user` o `admin` y valida el texto | `GET /search?q` | BSQ-10, BSQ-E1, BSQ-E2 |
| 4 | api.search → core.projects, core.requirements, core.tasks, core.clients | Busca con el rol de solo lectura, sin acentos (`unaccent`), hasta 6 por grupo (5 y si hay más), en el orden de BSQ-06 y BSQ-11 | `projects`, `clients`, `requirements`, `objectives` | BSQ-03, BSQ-04, BSQ-05, BSQ-06, BSQ-08, BSQ-11, BSQ-12 |
| 5 | web → api.docs → jiku-docs | Pide la búsqueda de documentos con la identidad de la persona y un límite de 6; el módulo decide qué puede leer | `GET /docs/search?q&limit=6` → `documents.search` | BSQ-07, BSQ-08, DOC-03, DOC-04 |
| 6 | web → persona | Muestra cada grupo a medida que llega, solo para el último texto; una búsqueda que falla o tarda más de 10 s muestra su aviso y deja los demás grupos | — | BSQ-02, BSQ-09, BSQ-E3, BSQ-E4 |
| 7 | persona → web | Elige un resultado (clic o Enter): el gestor abre su detalle, cierra el panel y vacía el campo | — | BSQ-09 |
