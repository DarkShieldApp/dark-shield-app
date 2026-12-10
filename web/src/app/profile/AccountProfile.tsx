'use client';
import Link from 'next/link';
import SignOutButton from '../../components/SignOutButton';
import { useAuth } from '../../components/AuthProvider';
import ProfileView from './profile-view';
export default function AccountProfile() {
  const { account } = useAuth();
  return account ? (
    <>
      <ProfileView data={account} />
      {account.authorization?.roleCode === 'admin' && (
        <p>
          <Link href="/admin/abuse">Administración anti-abuso</Link>
        </p>
      )}
      <SignOutButton />
    </>
  ) : null;
}
