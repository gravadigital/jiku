import fs from 'node:fs';
import path from 'node:path';

// Geometría de las pantallas según design_handoff_jiku_identity/designs/Jiku App.dc.html, que
// el README declara "fuente de verdad visual". El contenido no cambia — sólo la parte visual.
//
// Este guardia cubre lo que el prototipo fija como medida y el código resolvía con valores
// propios: las fracciones de las filas de filtros, el minmax de las grillas de cards y el gap
// de 18px del sistema (que en varios módulos era 1rem, 2rem o 0.5rem).
const WEB_SRC = path.resolve(__dirname, '..');
const read = (relative: string): string => fs.readFileSync(path.join(WEB_SRC, relative), 'utf8');

describe('handoff — filas de filtros en grid con las fracciones del prototipo', () => {
  // El prototipo arma cada fila de filtros como grid, no como flex con ratios: las columnas
  // quedan alineadas entre pantallas y el gap entra en el reparto en vez de sumarse por fuera.
  const CASES = [
    // Requirement 134: «Proyectos» has the one-row bar of proyectos.html (36px controls, order
    // on the right) and «Requisitos» has the bar of requisitos.html (combo, search, «Filtros»,
    // order), guarded with the requirement and task detail below.
    {
      screen: 'Actores',
      file: 'features/clients/components/ClientListFilters/ClientListFilters.module.scss',
      columns: '2fr 1fr 1fr',
    },
  ] as const;

  for (const { screen, file, columns } of CASES) {
    describe(screen, () => {
      const source = read(file);

      it(`la fila es grid de \`${columns}\``, () => {
        expect(source).toMatch(/display:\s*grid/);
        expect(source.replace(/\s+/g, ' ')).toContain(`grid-template-columns: ${columns}`);
      });

      it('el gap es el del sistema (--space-grid-gap, 18px)', () => {
        expect(source).toMatch(/gap:\s*var\(--space-grid-gap\)/);
      });

      it('los campos ya no reparten con ratios propios de flex', () => {
        // `flex: 6 6 0`, `flex: 4.1`, `flex: 2` — el reparto ahora lo hace el grid. Se busca la
        // propiedad `flex` exacta (no `flex-direction`, que sigue siendo legítima dentro de un
        // campo para apilar label sobre control).
        expect(source).not.toMatch(/(?<![-\w])flex:\s*[\d.]/);
      });
    });
  }
});

describe('handoff — grillas de cards a minmax(250px, 1fr)', () => {
  // El prototipo usa repeat(auto-fill, minmax(250px,1fr)) en las cuatro grillas de cards, que
  // al ancho de diseño (1400px) da cuatro columnas. Con minmax de 300/350px daban tres.
  const CASES = [
    // Requirement 134: «Proyectos» and the projects of an actor are no longer card grids but row
    // tables (proyectos.html, actores-detalle.html); their geometry is guarded below.
    {
      label: 'Tareas por proyecto',
      file: 'features/objectives/components/ObjectivesGroup/ObjectivesGroup.module.scss',
    },
  ] as const;

  for (const { label, file } of CASES) {
    describe(label, () => {
      const source = read(file);

      it('la grilla es auto-fill con minmax(250px, 1fr)', () => {
        expect(source.replace(/\s+/g, ' ')).toMatch(
          /grid-template-columns: repeat\(auto-fill, minmax\(250px, 1fr\)\)/
        );
      });

      it('no quedan minmax de 300px ni 350px, ni auto-fit', () => {
        expect(source).not.toMatch(/minmax\(\s*3[05]0px/);
        expect(source).not.toMatch(/auto-fit/);
      });
    });
  }
});

// Requirement 134: the «gap de grilla» guard covered the card grids of «Proyectos» and of the
// projects of an actor; both are row tables now (see «requirement 134 — row tables» below).

describe('requirement 134 — requirement and task detail: main column and a 360px aside', () => {
  // requisitos-detalle.html and tareas-detalle.html: `minmax(0, 1fr) 360px`, 16px apart, so the
  // detail does not overflow at 1200px (the old `minmax(560px, 1fr) 380px` did).
  it('the detail grid of the requirement and task screens is minmax(0, 1fr) 360px', () => {
    const source = read('features/requirements/components/WorkKit/WorkKit.module.scss').replace(
      /\s+/g,
      ' '
    );
    expect(source).toContain('grid-template-columns: minmax(0, 1fr) 360px');
    expect(source).not.toMatch(/minmax\(560px/);
    expect(source).toMatch(/\.detailGrid \{[^}]*gap: var\(--space-4\)/);
  });

  it('the requirements bar uses the controls of requisitos.html, not a grid of fields', () => {
    const source = read('features/requirements/components/RequirementFilters/RequirementFilters.tsx');
    expect(source).toContain('SearchCombo');
    expect(source).toContain('FiltersButton');
    expect(source).toContain('SortButton');
  });
});

describe('requirement 134 — row tables of «Proyectos» and of an actor', () => {
  // proyectos.html and actores-detalle.html: a 36px header in caps and 40px rows, the whole row a
  // link; the detail of an actor and of a project put a 360px aside next to the main column.
  it('the row table has a 36px header and 40px rows', () => {
    const source = read('features/projects/components/LinkRowsTable/LinkRowsTable.module.scss');
    expect(source).toMatch(/height:\s*var\(--size-36\)/);
    expect(source).toMatch(/height:\s*var\(--height-row\)/);
  });

  it('«Proyectos» uses the columns of proyectos.html, with the main one keeping 180px', () => {
    const source = read('features/projects/components/ProjectsBoard/ProjectsBoard.tsx');
    expect(source).toContain("track: 'minmax(180px, 1.6fr)'");
    // The description keeps a few words at 1200 instead of collapsing to a letter (requirement 134).
    expect(source).toContain("track: 'minmax(64px, 1.2fr)'");
    // The tag, pill and date columns: the reference width as a ceiling over their own width.
    expect(source).toContain("track: 'minmax(max-content, 104px)'");
  });

  for (const file of [
    'features/clients/components/ClientDetail/ClientDetail.module.scss',
    'features/projects/components/ProjectDetail/ProjectDetail.module.scss',
  ]) {
    it(`${path.basename(file)}: main column and a 360px aside, 16px apart`, () => {
      const source = read(file).replace(/\s+/g, ' ');
      expect(source).toContain('grid-template-columns: minmax(0, 1fr) 360px');
      expect(source).toMatch(/gap: var\(--space-4\)/);
    });
  }
});
