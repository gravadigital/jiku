import React from 'react';
import jikuLogoOnDark from '@root/assets/jiku-logo-oscuro.png';
import jikuLogo from '@root/assets/jiku-logo.png';
import styles from './BrandLogo.module.scss';

function imageSrc(image: unknown): string {
  return (image as { src?: string }).src ?? (image as string);
}

/**
 * The Jiku logo of the pages outside the shell (login, «sin permisos», 404): the dark-text one
 * in light mode and the light-text one in dark mode. Both are rendered and the theme hides one
 * with CSS, so the right one shows before the first paint; the hidden one leaves the
 * accessibility tree with it.
 */
export function BrandLogo({ height }: { readonly height: 26 | 40 }) {
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={imageSrc(jikuLogo)} alt="Jiku" height={height} className={styles.onlyLight} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={imageSrc(jikuLogoOnDark)} alt="Jiku" height={height} className={styles.onlyDark} />
    </>
  );
}
