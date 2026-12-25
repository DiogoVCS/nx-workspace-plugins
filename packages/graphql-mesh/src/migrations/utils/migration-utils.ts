import { getProjects, ProjectConfiguration, Tree } from '@nrwl/devkit';

export function getGraphqlMeshProjects(tree: Tree) {
  const projects = getProjects(tree);
  const filtered = new Map<string, ProjectConfiguration>();
  projects.forEach((value: ProjectConfiguration, key: string) => {
    if (isGraphqlMeshProject(value)) {
      filtered.set(key, value);
    }
  });

  return filtered;
}

export function isGraphqlMeshProject(project: ProjectConfiguration): boolean {
  return ['build', 'serve', 'start'].some(
    (command: string) =>
      project?.targets?.[command]?.executor ===
      `@diogovcs/graphql-mesh:${command}`
  );
}
