import { describe, expect, it } from 'vitest';
import { defaultCrumbs } from './default-crumbs';

describe('defaultCrumbs', () => {
  it.each([
    ['/clients', [{ label: 'Actores' }]],
    ['/projects', [{ label: 'Proyectos' }]],
    ['/requirements', [{ label: 'Requisitos' }]],
    ['/objectives', [{ label: 'Tareas' }]],
  ])('[ACC-20] a list %s shows only its section, as the current page', (path, expected) => {
    expect(defaultCrumbs(path)).toEqual(expected);
  });

  it('[ACC-20] a detail links its section and shows the entity by its id', () => {
    expect(defaultCrumbs('/requirements/24')).toEqual([
      { label: 'Requisitos', href: '/requirements' },
      { label: '#24', mono: true, href: undefined },
    ]);
  });

  it('[ACC-20] an edition links the section and the entity, then «Editar»', () => {
    expect(defaultCrumbs('/requirements/24/edit')).toEqual([
      { label: 'Requisitos', href: '/requirements' },
      { label: '#24', mono: true, href: '/requirements/24' },
      { label: 'Editar' },
    ]);
    expect(defaultCrumbs('/objectives/edit/7')).toEqual([
      { label: 'Tareas', href: '/objectives' },
      { label: '#7', mono: true, href: '/objectives/7' },
      { label: 'Editar' },
    ]);
  });

  it('[ACC-20] a creation names what is created', () => {
    expect(defaultCrumbs('/requirements/new')).toEqual([
      { label: 'Requisitos', href: '/requirements' },
      { label: 'Nuevo requisito' },
    ]);
    expect(defaultCrumbs('/objectives/new').at(-1)).toEqual({ label: 'Nueva tarea' });
  });

  it('[ACC-20] the screens of «Tiempo» and «Conectores» carry their group, without a link', () => {
    expect(defaultCrumbs('/worked-times')).toEqual([{ label: 'Tiempo' }, { label: 'Carga de horas' }]);
    expect(defaultCrumbs('/worked-times/report')).toEqual([
      { label: 'Tiempo' },
      { label: 'Reporte de horas' },
    ]);
    expect(defaultCrumbs('/time-allocation')).toEqual([{ label: 'Tiempo' }, { label: 'Asignación' }]);
    expect(defaultCrumbs('/docs')).toEqual([{ label: 'Conectores' }, { label: 'Documentación' }]);
  });

  it('[ACC-20] an unknown route has no crumbs', () => {
    expect(defaultCrumbs('/whatever')).toEqual([]);
  });
});
