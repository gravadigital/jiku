import 'mocha';
import 'should';
import { Client, Project } from '@jiku/models';
import { Reply } from '@jiku/nats-protocol';
import { dispatchQuery } from '../helpers/dispatch';
import { PROJECT_MAIN, PROJECT_OTHER, createWorld, destroyWorld } from './task-fixtures';
import { REQ_FOREIGN, createDomainWorld, destroyDomainWorld } from './domain-fixtures';

/**
 * `requirements.list` filtered by client (#134): the requirements of that client's projects. The
 * client hangs from the project, so the filter is a subquery over `projects`.
 */

interface Collection {
  items: Record<string, unknown>[];
  page: { limit: number; returned: number; cursor?: string; total?: number };
}

const CLIENT_ID = 134001;
const OTHER_CLIENT_ID = 134002;

function items(reply: Reply<Collection>): Record<string, unknown>[] {
  reply.status.should.equal('success', JSON.stringify(reply));
  return reply.data!.items;
}

describe('queries/requirements — filter by client (#134)', () => {
  before(async () => {
    await createWorld([PROJECT_MAIN, PROJECT_OTHER]);
    await createDomainWorld();
    await Client.create({ id: CLIENT_ID, name: 'Cliente 134' });
    await Client.create({ id: OTHER_CLIENT_ID, name: 'Cliente sin proyectos' });
    await Project.update({ clientId: CLIENT_ID }, { where: { id: PROJECT_OTHER } });
  });

  after(async () => {
    await Project.update({ clientId: null }, { where: { id: PROJECT_OTHER } });
    await destroyDomainWorld();
    await destroyWorld();
    await Client.destroy({ where: { id: [CLIENT_ID, OTHER_CLIENT_ID] } });
  });

  it('[REQ-22] filters the requirements list by client: only the requirements of its projects', async () => {
    const reply = await dispatchQuery<Collection>('requirements.list', {
      filter: { clientId: CLIENT_ID },
      page: { limit: 200 },
    });

    const rows = items(reply);
    rows.length.should.be.above(0);
    rows.forEach((row) => row.projectId!.should.equal(PROJECT_OTHER));
    rows.map((row) => row.id).should.containEql(REQ_FOREIGN);
  });

  it('[REQ-22] [REQ-23] the count by client matches the list by client', async () => {
    const list = await dispatchQuery<Collection>('requirements.list', {
      filter: { clientId: CLIENT_ID },
      page: { limit: 200 },
    });
    const count = await dispatchQuery<Collection>('requirements.list', {
      filter: { clientId: CLIENT_ID },
      count: 'only',
    });

    count.status.should.equal('success', JSON.stringify(count));
    count.data!.page.total!.should.equal(items(list).length);
  });

  it('[REQ-22] a client without projects matches no requirement', async () => {
    const reply = await dispatchQuery<Collection>('requirements.list', {
      filter: { clientId: OTHER_CLIENT_ID },
    });

    items(reply).should.deepEqual([]);
  });

  it('[REQ-22] combines with the project filter', async () => {
    const reply = await dispatchQuery<Collection>('requirements.list', {
      filter: { clientId: CLIENT_ID, projectId: PROJECT_MAIN },
    });

    items(reply).should.deepEqual([]);
  });

  it('[REQ-22] `clientId: null` is the requirements of projects without a client', async () => {
    // The domain fixtures give PROJECT_MAIN a client: PROJECT_OTHER is left without one here.
    await Project.update({ clientId: null }, { where: { id: PROJECT_OTHER } });
    try {
      const reply = await dispatchQuery<Collection>('requirements.list', {
        filter: { clientId: null },
        page: { limit: 200 },
      });

      const rows = items(reply);
      rows.map((row) => row.id).should.containEql(REQ_FOREIGN);
      rows.forEach((row) => row.projectId!.should.equal(PROJECT_OTHER));
    } finally {
      await Project.update({ clientId: CLIENT_ID }, { where: { id: PROJECT_OTHER } });
    }
  });

  it('[REQ-E21] a client that is not an integer is `invalid_fields`', async () => {
    const reply = await dispatchQuery<Collection>('requirements.list', {
      filter: { clientId: 'acme' },
    });

    reply.status.should.equal('failure');
    reply.errorCode!.should.equal('invalid_fields');
  });
});
