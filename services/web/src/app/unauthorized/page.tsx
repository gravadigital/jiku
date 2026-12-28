import { StandalonePage } from '@/shared/components/layout/StandalonePage';
import { Icon } from '@/shared/components/ui/Icon';
import { SignOutButton } from './SignOutButton';
import styles from './styles.module.scss';

// ACC-07: an external user signed in to the internal manager. Both ways out end the session in
// the provider too (ACC-13), so the next sign-in can pick another account.
export default function UnauthorizedPage() {
  return (
    <StandalonePage>
      <section className={styles.card}>
        <span className={styles.glyph}>
          <Icon name="lock" size={24} />
        </span>
        <div className={styles.heading}>
          <span className={styles.kicker}>Acceso no autorizado</span>
          <h1 className={styles.title}>Tu cuenta no tiene permisos para esta aplicación</h1>
          <p className={styles.message}>
            Iniciaste sesión con una cuenta de usuario externo. Esta instancia de Jiku solo está
            disponible para usuarios internos de la organización.
          </p>
        </div>
        <div className={styles.support}>
          <span className={styles.supportTitle}>Qué podés hacer</span>
          <span className={styles.supportText}>
            Entrá con tu cuenta interna, o pedí acceso a quien administra Jiku en tu organización.
          </span>
        </div>
        <SignOutButton />
      </section>
    </StandalonePage>
  );
}
