import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import HashSectionLink from './HashSectionLink.tsx';
import type { NavLinkItem } from './siteNav.ts';

interface NavItemLinkProps {
  item: NavLinkItem;
  className?: string;
  onClick?: () => void;
  /** Sets `data-nav`, which the header uses to place its sliding pill. */
  dataNav?: string;
  children: ReactNode;
}

/** A nav item's link: section links (with a #) scroll on the home page, others route normally. */
export default function NavItemLink({ item, className, onClick, dataNav, children }: NavItemLinkProps) {
  if (item.to.includes('#')) {
    return (
      <HashSectionLink to={item.to} className={className} onClick={onClick} data-nav={dataNav}>
        {children}
      </HashSectionLink>
    );
  }
  return (
    <Link to={item.to} className={className} onClick={onClick} data-nav={dataNav}>
      {children}
    </Link>
  );
}
