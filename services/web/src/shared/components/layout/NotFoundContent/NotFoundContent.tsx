'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Button, ButtonLink } from '@/shared/components/ui/Button';
import styles from './NotFoundContent.module.scss';

const SHORTCUTS = [
  { label: 'Requisitos', href: '/requirements' },
  { label: 'Tareas', href: '/objectives' },
  { label: 'Carga de horas', href: '/worked-times' },
  { label: 'Documentación', href: '/docs' },
];

/**
 * ACC-21: an address that does not exist says so, shows the address asked for and offers the
 * ways back, instead of the framework's bare page. Inside the shell with a session, in the
 * standalone frame without one.
 */
export function NotFoundContent() {
  const pathname = usePathname();
  const router = useRouter();

  return (
    <section className={styles.section}>
      <div className={styles.head}>
        <span className={styles.code} aria-hidden="true">
          404
        </span>
        <span className={styles.divider} aria-hidden="true" />
        <div className={styles.headText}>
          <h1 className={styles.title}>No encontramos esta página</h1>
          <span className={styles.lead}>
            La dirección <span className={styles.address}>{pathname}</span> no existe o fue
            movida.
          </span>
        </div>
      </div>
      <div className={styles.actions}>
        <ButtonLink href="/projects" variant="primary">
          Ir a Proyectos
        </ButtonLink>
        <Button variant="tertiary" iconName="arrowLeft" onClick={() => router.back()}>
          Volver
        </Button>
      </div>
      <div className={styles.rule} aria-hidden="true" />
      <nav className={styles.shortcuts} aria-labelledby="not-found-shortcuts">
        <span id="not-found-shortcuts" className={styles.shortcutsTitle}>
          Accesos directos
        </span>
        <div className={styles.links}>
          {SHORTCUTS.map((shortcut) => (
            <Link key={shortcut.href} href={shortcut.href} className={styles.link}>
              {shortcut.label}
            </Link>
          ))}
        </div>
      </nav>
    </section>
  );
}
