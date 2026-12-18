import { useEffect, useState } from 'react';
import { resolveApiUrl } from '../api/client.ts';

/** A row of `GET /api/public/trusted-partners` (managed by admins). */
interface TrustedPartnerApi {
  name?: string;
  logoUrl?: string;
}

export interface TrustedPartnerLogo {
  name: string;
  logo: string;
}

/** Partner logos for social proof. Empty until loaded, and stays empty if the API fails. */
export function useTrustedPartners(): TrustedPartnerLogo[] {
  const [partners, setPartners] = useState<TrustedPartnerLogo[]>([]);

  useEffect(() => {
    let cancelled = false;
    fetch(resolveApiUrl('/public/trusted-partners'))
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { partners?: TrustedPartnerApi[] } | null) => {
        if (cancelled || !Array.isArray(data?.partners)) return;
        setPartners(
          data.partners
            .map((p) => ({ name: p?.name || '', logo: p?.logoUrl || '' }))
            .filter((p) => p.name && p.logo)
        );
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  return partners;
}
