import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import HashSectionLink from './HashSectionLink.tsx';
import type { NavLinkItem } from './siteNav.ts';

/** A nav item's link: section links (with a #) scroll on the home page, others route normally. */
export default function NavItemLink({ item, className, onClick, children }: { item: NavLinkItem; className?: string; onClick?: () => void; children: ReactNode }) {
  if (item.to.includes('#')) {
    return (
      <HashSectionLink to={item.to} className={className} onClick={onClick}>
        {children}
      </HashSectionLink>
    );
  }
  return (
    <Link to={item.to} className={className} onClick={onClick}>
      {children}
    </Link>
  );
}
