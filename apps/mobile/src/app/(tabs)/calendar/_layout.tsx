import { HeaderAction, icons } from '@/components/header-action';
import { TabStack } from '@/components/stack';

export default function Layout() { return <TabStack title="Agenda" right={() => <HeaderAction label="Créer un événement" icon={icons.plus} to="/event-form" />} />; }
