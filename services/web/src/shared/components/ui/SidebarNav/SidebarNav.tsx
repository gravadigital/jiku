'use client';
import React from 'react';
import Link from 'next/link';
import { cn } from '@/shared/utils/cn';
import jikuLogoOnDark from '@root/assets/jiku-logo-oscuro.png';
import { Avatar } from '../Avatar';
import { Icon, type IconName } from '../Icon';
import { IconButton } from '../IconButton';
import styles from './SidebarNav.module.scss';

export interface SidebarNavItem {
  readonly key: string;
  readonly label: string;
  readonly icon: IconName;
  readonly href: string;
  /** A red counter after the label, with its legend on hover (HOR-24); none when absent. */
  readonly badge?: { readonly count: number; readonly title: string };
}

/** A labelled group of the menu (ACC-14: «Trabajo», «Tiempo», «Conectores»). */
export interface SidebarNavGroup {
  readonly key: string;
  readonly label: string;
  readonly items: readonly SidebarNavItem[];
}

export interface SidebarNavUser {
  readonly name: string;
}

export interface SidebarNavProps {
  readonly groups: readonly SidebarNavGroup[];
  /** Key of the active item. It comes by prop: the component does not read the route. */
  readonly activeKey: string;
  readonly user: SidebarNavUser;
  readonly onLogout: () => void;
  /** The theme switch of the footer, between the identity and «Cerrar sesión». */
  readonly footerSlot?: React.ReactNode;
  /** What goes above the identity in the footer: the missing hours and today's (HOR-25, HOR-26). */
  readonly footerTop?: React.ReactNode;
}

function imageSrc(image: unknown): string {
  return (image as { src?: string }).src ?? (image as string);
}

/**
 * The sidebar of the shell (requirement 134, ACC-14): 240px, dark in both modes, so its logo is
 * always the one with light text. The menu goes in labelled groups without sub-items; the footer
 * carries the identity (ACC-12), the theme switch and «Cerrar sesión».
 */
export function SidebarNav({
  groups,
  activeKey,
  user,
  onLogout,
  footerSlot,
  footerTop,
}: SidebarNavProps) {
  const name = user.name.trim();
  const visibleGroups = groups.filter((group) => group.items.length > 0);

  return (
    <nav className={styles.sidebar} aria-label="Navegación principal">
      <div className={styles.brand}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={imageSrc(jikuLogoOnDark)} alt="Jiku" height={26} className={styles.logo} />
      </div>
      <div className={styles.nav}>
        {visibleGroups.map((group) => {
          const labelId = `sidebar-group-${group.key}`;
          return (
            <div key={group.key} className={styles.group}>
              <span id={labelId} className={styles.groupLabel}>
                {group.label}
              </span>
              <ul className={styles.list} aria-labelledby={labelId}>
                {group.items.map((item) => {
                  const isActive = item.key === activeKey;
                  return (
                    <li key={item.key}>
                      <Link
                        href={item.href}
                        className={cn(styles.link, { [styles.linkActive]: isActive })}
                        aria-current={isActive ? 'page' : undefined}
                      >
                        <span className={styles.icon}>
                          <Icon name={item.icon} size={20} />
                        </span>
                        <span className={styles.label}>{item.label}</span>
                        {item.badge && (
                          <span className={styles.badge} title={item.badge.title}>
                            {item.badge.count}
                          </span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
      <div className={styles.footer}>
        {footerTop}
        <div className={styles.footerRow}>
          {/* ACC-12: the identity only shows when there is a name to show. */}
          {name ? (
            <>
              <Avatar name={name} size="xs" tone="sidebar" nameVisible />
              <span className={styles.userName} title={name}>
                {name}
              </span>
            </>
          ) : (
            <span className={styles.userName} />
          )}
          {footerSlot}
          <IconButton icon="logout" label="Cerrar sesión" tone="sidebar" onClick={onLogout} />
        </div>
      </div>
    </nav>
  );
}
