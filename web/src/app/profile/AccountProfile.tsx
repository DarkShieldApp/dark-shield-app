'use client';
import SignOutButton from '../../components/SignOutButton';
import { useAuth } from '../../components/AuthProvider';
import ProfileView from './profile-view';
export default function AccountProfile() {
  const { account } = useAuth();
  return account ? (
    <>
      <ProfileView data={account} />
      <SignOutButton />
    </>
  ) : null;
}
