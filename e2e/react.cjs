// Use Nx's own Jest, Babel and project configuration.
module.exports = function generateReactLibrary({ nx, write }) {
  nx(
    'generate',
    '@nrwl/react:library',
    'ui',
    '--style=none',
    '--unitTestRunner=jest',
    '--interactive=false'
  );
  write(
    'libs/ui/src/lib/ui.tsx',
    `export default function Ui({message = 'Hello'}: {message?: string}) {
  return <h1>{message}</h1>;
}
`
  );
  write(
    'libs/ui/src/lib/ui.spec.tsx',
    `import {render} from '@testing-library/react';
import Ui from './ui';

it('shows the default message', () => {
  expect(render(<Ui />).getByRole('heading').textContent).toBe('Hello');
});
`
  );
};
