import React from 'react';
import styles from './styles.module.scss';

export default function Layout({ children }: { readonly children: React.ReactNode }) {
  return (
    <div className={styles.container}>
      <section className={styles.left}>{children}</section>
      {/* The panel is decorative: its copy is the brand's, not instructions of the screen. It goes
          in the layout and not in the page so the copy does not compete with the form's h1. */}
      <aside className={styles.right}>
        <div className={styles.panelCopy}>
          <p className={styles.panelTitle}>El eje es el proyecto</p>
          <p className={styles.panelLead}>
            Todo lo que el equipo hace —requisitos, tareas, horas— cuelga de un proyecto. Jiku es
            el lugar donde eso se ve junto.
          </p>
        </div>
      </aside>
    </div>
  );
}
