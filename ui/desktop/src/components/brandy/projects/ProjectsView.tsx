import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { Brand, Project } from '../../../brandy/api';
import { brandOfProject } from '../../../brandy/projects';
import { cn } from '../../../utils';
import { MoreMenu } from '../menu';
import { useBrandNews, type BrandNews } from '../threads/needs';
import { Btn, Icon, IconBtn, Page } from '../ui';
import { openPlace, saveProject, useBrands, useProjects } from '../workflows/store';
import { timeAgo } from '../workflows/text';
import { iconOf } from './icons';
import { inOrder, type Order } from './order';
import { ProjectSheet } from './ProjectSheet';
import { useProjectMenu } from './useProjectMenu';

function Card({ project, news }: { project: Project; news?: BrandNews }) {
  const navigate = useNavigate();
  const { items, sheets } = useProjectMenu(project);
  const open = async () => {
    await openPlace(project.id);
    navigate('/');
  };
  return (
    <li className="b-pcard">
      <button type="button" className="b-pcard-main" onClick={() => void open()}>
        <i className="b-emblem" aria-hidden="true">
          <Icon name={iconOf(project)} />
        </i>
        <span>
          <b>{project.name}</b>
          {project.goal && <span className="b-goal">{project.goal}</span>}
          <small>
            {news?.waiting ? `${news.waiting} waiting for you` : timeAgo(project.openedAt)}
          </small>
        </span>
      </button>
      <IconBtn
        icon="pin"
        label={project.pinned ? `Unpin ${project.name}` : `Pin ${project.name} to the sidebar`}
        aria-pressed={project.pinned}
        className={cn('b-pinned', project.pinned && 'b-on')}
        onClick={() => void saveProject({ ...project, pinned: !project.pinned })}
      />
      <MoreMenu label={`More for ${project.name}`} items={items} />
      {sheets}
    </li>
  );
}

function Cards({
  brand,
  projects,
  news,
}: {
  brand?: Brand;
  projects: Project[];
  news: Map<string, BrandNews>;
}) {
  return (
    <section className="b-shelved">
      {brand && (
        <div className="b-shelf-h">
          <h2 className="b-h2">{brand.name}</h2>
        </div>
      )}
      <ul className="b-pcards">
        {projects.map((project) => (
          <Card key={project.id} project={project} news={news.get(project.id)} />
        ))}
      </ul>
    </section>
  );
}

export default function ProjectsView() {
  const navigate = useNavigate();
  const { current, brands } = useBrands();
  const { projects } = useProjects();
  const news = useBrandNews();
  const [query, setQuery] = useState<string | null>(null);
  const [order, setOrder] = useState<Order>('opened');
  const [adding, setAdding] = useState(false);

  const words = (query ?? '').trim().toLowerCase();
  const found = inOrder(
    projects.filter(({ name, goal }) => `${name} ${goal}`.toLowerCase().includes(words)),
    order
  );
  const groups = [...brands]
    .sort((a, b) => Number(b.id === current?.id) - Number(a.id === current?.id))
    .map((brand) => ({
      brand,
      projects: found.filter((project) => brandOfProject(project, brands)?.id === brand.id),
    }))
    .filter((group) => group.projects.length > 0);

  return (
    <Page
      title="Projects"
      className="b-shelves"
      description={
        projects.length > 0
          ? undefined
          : 'A project has its own chat, files and instructions, and still knows your brand.'
      }
      actions={
        <>
          {projects.length > 0 && (
            <>
              <IconBtn
                icon="search"
                label="Search projects"
                aria-pressed={query !== null}
                onClick={() => setQuery(query === null ? '' : null)}
              />
              <MoreMenu
                label="Sort"
                button={<IconBtn icon="sort" label="Sort projects" />}
                items={[
                  {
                    icon: order === 'opened' ? 'check' : 'history',
                    label: 'Last opened',
                    onSelect: () => setOrder('opened'),
                  },
                  {
                    icon: order === 'name' ? 'check' : 'edit',
                    label: 'Name',
                    onSelect: () => setOrder('name'),
                  },
                ]}
              />
            </>
          )}
          <Btn look="primary" onClick={() => setAdding(true)}>
            New project
          </Btn>
        </>
      }
    >
      {query !== null && (
        <div className="b-plugbar">
          <div className="b-searchbox">
            <Icon name="search" />
            <input
              autoFocus
              value={query}
              placeholder="Search projects"
              aria-label="Search projects"
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => event.key === 'Escape' && setQuery(null)}
            />
            <IconBtn icon="x" label="Close the search" onClick={() => setQuery(null)} />
          </div>
        </div>
      )}
      {brands.length > 1 ? (
        groups.map((group) => <Cards key={group.brand.id} news={news} {...group} />)
      ) : (
        <Cards projects={found} news={news} />
      )}
      {words && found.length === 0 && <p className="b-dim">No project matches “{query}”.</p>}
      {projects.length === 0 && (
        <ul className="b-ideas">
          {[
            ['rocket', 'A launch', 'Posts, emails and a page that belong together'],
            ['calendar', 'A campaign', 'Everything for one season or one offer'],
            ['globe', 'A website', 'Pages, articles and search work in one place'],
          ].map(([icon, title, text]) => (
            <li key={title}>
              <Icon name={iconOf({ icon })} />
              <b>{title}</b>
              <small>{text}</small>
            </li>
          ))}
        </ul>
      )}
      {adding && <ProjectSheet onClose={() => setAdding(false)} onDone={() => navigate('/')} />}
    </Page>
  );
}
