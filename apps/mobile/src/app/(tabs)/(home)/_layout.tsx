import { HeaderAction, icons } from '@/components/header-action';
import { TabStack } from '@/components/stack';

export default function Layout() { return <TabStack title="Aujourd’hui" right={() => <><HeaderAction label="Notifications" icon={icons.bell} to="/notifications" /><HeaderAction label="Rechercher" icon={icons.search} to="/search" /></>} />; }
