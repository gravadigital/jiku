'use client';

import React, { type FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'react-toastify';
import { PageCrumbs } from '@/shared/components/layout';
import {
  Button,
  ButtonLink,
  IconButton,
  Input,
  Loader,
  Select,
  ViewHeader,
} from '@/shared/components/ui';
import { useClients } from '../../hooks/useClients';
import { useCreateProject } from '../../hooks/useCreateProject';
import { useProject } from '../../hooks/useProject';
import { useUpdateProject } from '../../hooks/useUpdateProject';
import styles from './ProjectForm.module.scss';
import {
  LINK_KEYS,
  STATUS_OPTIONS,
  TYPE_OPTIONS,
  buildPayload,
  dateToInputValue,
  inputValueToDate,
  newProjectValues,
  projectToValues,
  type ProjectFormValues,
} from './projectFormValues';
import type { CreateProjectPayload } from '../../types/project.types';

type ProjectFormProps =
  | { readonly mode: 'create'; readonly initialClientId?: number | null }
  | { readonly mode: 'edit'; readonly projectId: number };

/**
 * The one project form (PRY-06, PRY-11): «Nuevo proyecto» and «Editar» share it. Editing reads the
 * project first and stays in «Cargando...» until it answers.
 */
export function ProjectForm(props: ProjectFormProps) {
  const editId = props.mode === 'edit' ? props.projectId : 0;
  const { data: project, isSuccess } = useProject({ id: editId, enabled: editId > 0 });
  const { data: clients, isLoading: loadingClients } = useClients();

  if (loadingClients || (editId > 0 && (!isSuccess || !project))) {
    return <Loader label="Cargando..." />;
  }

  const initial =
    props.mode === 'edit' && project
      ? projectToValues(project)
      : newProjectValues(props.mode === 'create' ? (props.initialClientId ?? null) : null);

  return (
    <ProjectFormBody
      key={editId || 'new'}
      mode={props.mode}
      projectId={editId}
      projectName={project?.name}
      initial={initial}
      clientOptions={(clients ?? []).map((client) => ({
        label: client.name,
        value: String(client.id ?? ''),
      }))}
    />
  );
}

interface ProjectFormBodyProps {
  readonly mode: 'create' | 'edit';
  readonly projectId: number;
  readonly projectName?: string;
  readonly initial: ProjectFormValues;
  readonly clientOptions: { label: string; value: string }[];
}

// The URL fields carry the leading link icon of proyectos-editar.html; the Mattermost group is a name.
const LINK_FIELDS: Record<
  (typeof LINK_KEYS)[number],
  { label: string; placeholder: string; mono?: boolean; link?: boolean }
> = {
  documentacion: { label: 'Documentación', placeholder: 'URL de documentación', link: true },
  mattermost_group_name: { label: 'Mattermost group name', placeholder: 'Nombre del grupo', mono: true },
  board_de_tareas: { label: 'Board de tareas', placeholder: 'URL del board', link: true },
  diseño: { label: 'Diseño', placeholder: 'URL de diseño', link: true },
};

function ProjectFormBody({ mode, projectId, projectName, initial, clientOptions }: ProjectFormBodyProps) {
  const [values, setValues] = useState<ProjectFormValues>(initial);
  const [newKey, setNewKey] = useState('');
  const [newValue, setNewValue] = useState('');
  const { push } = useRouter();
  const createProject = useCreateProject();
  const updateProject = useUpdateProject();
  const pending = createProject.isPending || updateProject.isPending;
  const isEdit = mode === 'edit';
  const backHref = isEdit ? `/projects/${projectId}` : '/projects';

  const set = <K extends keyof ProjectFormValues>(field: K, value: ProjectFormValues[K]) =>
    setValues((current) => ({ ...current, [field]: value }));
  const setPair = (key: string, value: string) =>
    setValues((current) => ({ ...current, keyValuePairs: { ...current.keyValuePairs, [key]: value } }));

  const customPairs = Object.entries(values.keyValuePairs).filter(
    ([key]) => !(LINK_KEYS as readonly string[]).includes(key)
  );

  const addPair = () => {
    const key = newKey.trim();
    if (!key || Object.hasOwn(values.keyValuePairs, key)) return;
    setPair(key, newValue);
    setNewKey('');
    setNewValue('');
  };

  const removePair = (key: string) =>
    setValues((current) => {
      const pairs = { ...current.keyValuePairs };
      delete pairs[key];
      return { ...current, keyValuePairs: pairs };
    });

  const save = () => {
    const payload = buildPayload(values, mode) as unknown as CreateProjectPayload | null;
    if (!payload) {
      toast.error('Hay campos obligatorios sin completar');
      return;
    }
    if (isEdit) {
      updateProject.mutate(
        { id: projectId, payload },
        {
          onError: () => {
            toast.error('Hubo un error al editar el proyecto');
          },
          onSuccess: () => {
            push(`/projects/${projectId}`);
            toast.success('Proyecto editado con éxito');
          },
        }
      );
      return;
    }
    createProject.mutate(payload, {
      onError: () => {
        toast.error('Hubo un error al crear el proyecto');
      },
      onSuccess: (created) => {
        push(`/projects/${created.id}`);
        toast.success('Proyecto creado con éxito');
      },
    });
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    save();
  };

  const title = isEdit ? 'Editar proyecto' : 'Nuevo proyecto';
  const required = 'Los campos con * son obligatorios';

  return (
    <div className={styles.page}>
      <PageCrumbs
        crumbs={
          isEdit
            ? [
                { label: 'Proyectos', href: '/projects' },
                { label: projectName ?? String(projectId), href: backHref },
                { label: 'Editar' },
              ]
            : [{ label: 'Proyectos', href: '/projects' }, { label: 'Nuevo proyecto' }]
        }
      />
      <ViewHeader
        title={title}
        subtitle={
          isEdit && projectName ? (
            <>
              <span>{projectName}</span>
              <span aria-hidden="true">·</span>
              <span>{required}</span>
            </>
          ) : (
            required
          )
        }
        actions={
          <>
            <ButtonLink href={backHref} variant="ghost">
              Cancelar
            </ButtonLink>
            <Button onClick={save} loading={pending} disabled={pending}>
              {isEdit ? 'Guardar cambios' : 'Crear proyecto'}
            </Button>
          </>
        }
      />

      <form className={styles.card} onSubmit={onSubmit} aria-label={title} noValidate>
        <section className={styles.section} aria-labelledby="project-form-data">
          <div className={styles.intro}>
            <h2 id="project-form-data" className={styles.sectionTitle}>
              Datos del proyecto
            </h2>
            <p className={styles.caption}>
              Identificación, actor, tipo y estado. El código se usa como referencia en integraciones.
            </p>
          </div>
          <div className={styles.grid}>
            <Input
              label="Nombre"
              required
              value={values.name}
              placeholder="Nombre del proyecto"
              onChange={(value) => set('name', value)}
            />
            <div className={styles.mono}>
              <Input
                label="Código"
                required
                value={values.code}
                placeholder="Código del proyecto"
                onChange={(value) => set('code', value)}
              />
            </div>
            <Select
              label="Cliente"
              placeholder="Cliente del proyecto"
              value={values.clientId ? String(values.clientId) : ''}
              onChange={(value) => set('clientId', value ? Number(value) : null)}
              options={clientOptions}
              searchable
            />
            <div className={styles.pair}>
              <Select
                label="Tipo"
                placeholder="Tipo"
                required
                value={values.type}
                onChange={(value) => set('type', value)}
                options={TYPE_OPTIONS}
              />
              <Select
                label="Estado"
                placeholder="Estado"
                required
                value={values.status}
                onChange={(value) => set('status', value)}
                options={STATUS_OPTIONS}
              />
            </div>
            <Input
              variant="date"
              label="Fecha de inicio"
              required
              value={dateToInputValue(values.initDate)}
              onChange={(value) => set('initDate', inputValueToDate(value))}
            />
            <Input
              variant="date"
              label="Fecha de cierre estimada"
              value={dateToInputValue(values.endDate)}
              onChange={(value) => set('endDate', inputValueToDate(value))}
            />
            <div className={styles.full}>
              <Input
                variant="textarea"
                label="Descripción"
                required
                value={values.description}
                placeholder="Descripción del proyecto"
                onChange={(value) => set('description', value)}
              />
            </div>
          </div>
        </section>

        <hr className={styles.divider} />

        <section className={styles.section} aria-labelledby="project-form-links">
          <div className={styles.intro}>
            <h2 id="project-form-links" className={styles.sectionTitle}>
              Enlaces
            </h2>
            <p className={styles.caption}>Accesos que se muestran en el detalle del proyecto.</p>
          </div>
          <div className={styles.grid}>
            {LINK_KEYS.map((key) => (
              <div key={key} className={LINK_FIELDS[key].mono ? styles.mono : undefined}>
                <Input
                  label={LINK_FIELDS[key].label}
                  value={values.keyValuePairs[key] ?? ''}
                  placeholder={LINK_FIELDS[key].placeholder}
                  icon={LINK_FIELDS[key].link ? 'link' : undefined}
                  onChange={(value) => setPair(key, value)}
                />
              </div>
            ))}
          </div>
        </section>

        <hr className={styles.divider} />

        <section className={styles.section} aria-labelledby="project-form-props">
          <div className={styles.intro}>
            <h2 id="project-form-props" className={styles.sectionTitle}>
              Propiedades personalizadas
            </h2>
            <p className={styles.caption}>Pares clave y valor propios de este proyecto.</p>
          </div>
          <div className={styles.props}>
            <div className={styles.propsHead} aria-hidden="true">
              <span>Clave</span>
              <span>Valor</span>
            </div>
            {customPairs.map(([key, value]) => (
              <div key={key} className={styles.propRow}>
                <Input variant="locked" label="Clave" hideLabel value={key} onChange={() => undefined} />
                <Input
                  label={`Valor de ${key}`}
                  hideLabel
                  value={value ?? ''}
                  placeholder="Valor"
                  onChange={(next) => setPair(key, next)}
                />
                <IconButton icon="x" label={`Quitar ${key}`} size="lg" onClick={() => removePair(key)} />
              </div>
            ))}
            <div className={styles.propRow}>
              <Input label="Clave nueva" hideLabel placeholder="Clave" value={newKey} onChange={setNewKey} />
              <Input label="Valor nuevo" hideLabel placeholder="Valor" value={newValue} onChange={setNewValue} />
              <IconButton icon="plus" label="Agregar propiedad" size="lg" onClick={addPair} />
            </div>
            {customPairs.length === 0 && (
              <p className={styles.caption}>Sin propiedades personalizadas.</p>
            )}
          </div>
        </section>
      </form>
    </div>
  );
}
