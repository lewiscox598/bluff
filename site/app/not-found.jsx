// Any unknown address. Next.js's built-in 404 page uses inline style attributes, which the CSP blocks.
import { Placeholder } from '../lib/placeholder.jsx';

export const metadata = { title: 'Page not found | Bluff' };

export default function NotFound() {
  return <Placeholder title="Page not found" message="There is no page at this address." example="not-found" />;
}
