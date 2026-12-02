import { HeaderAction, icons } from '@/components/header-action';
import { TabStack } from '@/components/stack';

export default function Layout() { return <TabStack title="Boîte unifiée" right={() => <><HeaderAction label="Écrire un e-mail" icon={icons.compose} to="/compose" /><HeaderAction label="Rechercher" icon={icons.search} to="/search" /></>} />; }
