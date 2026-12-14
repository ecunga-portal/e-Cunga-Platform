import { Link, useLocation, type LinkProps } from 'react-router-dom';
import { handleMarketingHomeNavClick } from '../../utils/hashNavigation.ts';

export default function HomeTopLink({ onClick, ...rest }: Omit<LinkProps, 'to'>) {
  const location = useLocation();
  return (
    <Link
      to="/"
      {...rest}
      onClick={(e) => {
        onClick?.(e);
        if (!e.defaultPrevented) handleMarketingHomeNavClick(e, location);
      }}
    />
  );
}
