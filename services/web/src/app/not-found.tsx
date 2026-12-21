import React from 'react';
import { NotFoundContent } from '@/shared/components/layout/NotFoundContent';
import { StandalonePage } from '@/shared/components/layout/StandalonePage';

// ACC-21: an address that does not exist renders standalone, as the reference draws it: only the
// logo bar, without the sidebar or the top bar, with or without a session. `notFound()` from a
// screen of the shell renders (loggedin)/not-found.tsx, which looks the same.
export default function NotFound() {
  return (
    <StandalonePage>
      <NotFoundContent />
    </StandalonePage>
  );
}
