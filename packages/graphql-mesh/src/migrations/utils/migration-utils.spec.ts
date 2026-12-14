import { addProjectConfiguration, Tree } from '@nrwl/devkit';
import { createTreeWithEmptyV1Workspace } from '@nrwl/devkit/testing';

import {
  getGraphqlMeshProjects,
  isGraphqlMeshProject,
} from './migration-utils';

describe('migration utils', () => {
  describe('isGraphqlMeshProject', () => {
    it.each(['build', 'serve', 'start'])(
      'is true when the %s target uses the graphql-mesh executor',
      (target) => {
        expect(
          isGraphqlMeshProject({
            root: 'apps/a',
            targets: {
              [target]: { executor: `@diogovcs/graphql-mesh:${target}` },
            },
          })
        ).toBe(true);
      }
    );

    it('is false for other executors', () => {
      expect(
        isGraphqlMeshProject({
          root: 'apps/a',
          targets: { build: { executor: '@nrwl/js:tsc' } },
        })
      ).toBe(false);
    });

    it('is false when the executor is used for another target name', () => {
      expect(
        isGraphqlMeshProject({
          root: 'apps/a',
          targets: { compile: { executor: '@diogovcs/graphql-mesh:build' } },
        })
      ).toBe(false);
    });

    it('is false for a project without targets', () => {
      expect(isGraphqlMeshProject({ root: 'apps/a' })).toBe(false);
    });
  });

  describe('getGraphqlMeshProjects', () => {
    let tree: Tree;

    beforeEach(() => {
      tree = createTreeWithEmptyV1Workspace();
    });

    it('returns only the graphql-mesh projects', () => {
      addProjectConfiguration(tree, 'mesh-app', {
        root: 'apps/mesh-app',
        targets: { build: { executor: '@diogovcs/graphql-mesh:build' } },
      });
      addProjectConfiguration(tree, 'other-app', {
        root: 'apps/other-app',
        targets: { build: { executor: '@nrwl/js:tsc' } },
      });

      expect([...getGraphqlMeshProjects(tree).keys()]).toEqual(['mesh-app']);
    });
  });
});
