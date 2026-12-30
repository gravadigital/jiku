'use client';
import React from 'react';
import { ButtonLink } from '@/shared/components/ui/Button';
import styles from './styles.module.scss';
import type { CustomError } from '@/shared/types';

// The sign-in could not be completed: it shows in the login's left column, with the way back.
export default function ErrorPage({ error }: { readonly error: CustomError }) {
  return (
    <div className={styles.stack}>
      <h1 className={styles.title}>No pudimos completar el ingreso</h1>
      <p className={styles.message}>{error.message}</p>
      <ButtonLink href="/login" variant="primary" size="lg">
        Volver a intentar
      </ButtonLink>
    </div>
  );
}
