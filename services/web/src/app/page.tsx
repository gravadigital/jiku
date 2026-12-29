import { redirect } from 'next/navigation';

// «/» has no screen of its own: the axis of the product is the project.
export default function Home() {
  redirect('/projects');
}
