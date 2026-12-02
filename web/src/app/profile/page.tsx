import PermissionGuard from '../../components/PermissionGuard';
import AccountProfile from './AccountProfile';
export const metadata = { title: 'Mi perfil' };
export default function ProfilePage() {
  return (
    <div className="reading">
      <PermissionGuard returnTo="/profile">
        <AccountProfile />
      </PermissionGuard>
    </div>
  );
}
