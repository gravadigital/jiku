import 'mocha';
import 'should';
import { getStorageSigner, setStorageSigner } from '../../src/commands/files/storage';

/**
 * LA FORMA DE LA URL PREFIRMADA DE SUBIDA.
 *
 * El SDK de AWS v3 calcula un checksum CRC32 por defecto en `PutObject` (desde ~3.729) y, al
 * PREFIRMAR, lo mete como QUERY PARAM FIRMADO. Como al firmar todavía no hay cuerpo, el valor
 * es el CRC32 del contenido VACÍO: `AAAAAA==`.
 *
 * El resultado es que el objeto que el navegador sube nunca coincide con el checksum que la URL
 * declara, y el proveedor rechaza el PUT con 403. Y como una respuesta de error no lleva
 * cabeceras CORS, el navegador lo reporta como un fallo de CORS — un síntoma que apunta al
 * lugar equivocado y hace perder el tiempo configurando el bucket.
 *
 * Este test fija que la URL NO lleve esos parámetros. No se puede cubrir con el `S3Double`,
 * que reemplaza al firmador entero: hay que ejercitar el cliente real.
 */
describe('S3StorageSigner — forma de la URL prefirmada', () => {
  const ENV = {
    STORAGE_S3_ENDPOINT: 'https://sfo3.digitaloceanspaces.com',
    STORAGE_S3_CREDENTIALS_ACCESSKEY: 'AKIATESTTESTTEST',
    STORAGE_S3_CREDENTIALS_SECRETKEY: 'secreto-de-test',
    STORAGE_S3_BUCKETNAME: 'bucket-de-test',
    STORAGE_S3_REGION: 'sfo3',
  };

  const original: Record<string, string | undefined> = {};

  before(() => {
    for (const [key, value] of Object.entries(ENV)) {
      original[key] = process.env[key];
      process.env[key] = value;
    }
    // El firmador es un singleton perezoso: hay que descartar el que pueda haber quedado de
    // otro archivo para que se construya con las credenciales de test de acá.
    setStorageSigner(null);
  });

  after(() => {
    for (const key of Object.keys(ENV)) {
      if (original[key] === undefined) delete process.env[key];
      else process.env[key] = original[key];
    }
    // Y descartarlo al salir, para no filtrar estas credenciales al resto de la suite.
    setStorageSigner(null);
  });

  async function uploadParams(): Promise<URLSearchParams> {
    const signer = getStorageSigner();
    const url = await signer.signUpload('bucket-de-test/f/abc.png', 'image/png', 1234, 300);
    return new URL(url).searchParams;
  }

  it('no incluye el checksum CRC32 del cuerpo vacío', async () => {
    const params = await uploadParams();

    // `AAAAAA==` es el CRC32 del contenido vacío: su presencia ES el bug.
    (params.get('x-amz-checksum-crc32') === null).should.be.true();
    (params.get('x-amz-sdk-checksum-algorithm') === null).should.be.true();
  });

  it('no incluye ningún parámetro de checksum, de ningún algoritmo', async () => {
    const params = await uploadParams();

    const checksumParams = [...params.keys()].filter((key) =>
      key.toLowerCase().includes('checksum')
    );
    checksumParams.should.deepEqual([]);
  });

  it('sigue firmando lo que la subida necesita', async () => {
    const params = await uploadParams();

    params.get('X-Amz-Algorithm')!.should.equal('AWS4-HMAC-SHA256');
    params.get('X-Amz-Expires')!.should.equal('300');
  });

  it('[GAR-37] [ARC-05] signs the declared size and the MIME type as headers, so the storage refuses a PUT of another size or type', async () => {
    const params = await uploadParams();

    // Both travel as signed headers, not in the query: the browser sends them anyway (the
    // `Content-Type` of the Blob and the `Content-Length` it computes), and a value different
    // from the signed one breaks the signature. A PUT without `Content-Length` (chunked) cannot
    // match it either.
    params.get('X-Amz-SignedHeaders')!.should.equal('content-length;content-type;host');
    (params.get('Content-Length') === null).should.be.true();
  });

  async function downloadParams(mimeType: string, disposition: 'inline' | 'attachment'): Promise<URLSearchParams> {
    const url = await getStorageSigner().signDownload('bucket-de-test/f/abc', 'notas.md', disposition, 300, mimeType);
    return new URL(url).searchParams;
  }

  it('[ARC-31] the read link carries the disposition it is given, signed', async () => {
    const params = await downloadParams('image/svg+xml', 'attachment');
    params.get('response-content-disposition')!.should.startWith('attachment;');
  });

  it('[ARC-32] a text file is served as UTF-8 text: plain text in the browser, its own type downloaded', async () => {
    (await downloadParams('text/markdown', 'inline')).get('response-content-type')!.should.equal('text/plain; charset=utf-8');
    (await downloadParams('text/csv', 'attachment')).get('response-content-type')!.should.equal('text/csv; charset=utf-8');
    // Any other type keeps the stored `Content-Type`: the link does not override it.
    ((await downloadParams('image/png', 'inline')).get('response-content-type') === null).should.be.true();
  });
});
