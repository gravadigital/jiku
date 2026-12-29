'use client';
import React, { ReactElement, useState } from 'react';
import { signIn } from 'next-auth/react';
import { BrandLogo } from '@/shared/components/layout/BrandLogo';
import { Button } from '@/shared/components/ui/Button';
import styles from './styles.module.scss';

export default function Login(): ReactElement {
  const [loading, setLoading] = useState(false);

  const login = () => {
    setLoading(true);
    signIn('zitadel', { callbackUrl: '/login/enter' });
  };

  return (
    <div className={styles.formContainer}>
      <BrandLogo height={40} />
      <header className={styles.header}>
        <h1 className={styles.loginTitle}>Bienvenido</h1>
        <p className={styles.subtitle}>
          Gestión de proyectos, requisitos y horas del equipo. Entrá con tu cuenta para ver lo que
          tenés asignado.
        </p>
      </header>
      <div className={styles.actions}>
        <Button variant="primary" size="lg" onClick={login} loading={loading}>
          Iniciar sesión
        </Button>
      </div>
    </div>
  );
}
