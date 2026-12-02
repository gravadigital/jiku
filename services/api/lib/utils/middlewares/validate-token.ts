import {NextFunction, Request, Response} from 'express';
import {decodeAuthToken, expectedIssuer, getRolesFromToken, projectId} from '../auth-helper';
import logger from '../../logger';

const IDENTITY_URL = process.env.IDENTITY_URL as string;

/**
 * Corta el arranque si la configuración de autenticación no es utilizable. Es preferible
 * no levantar a levantar con la api abierta.
 */
export function assertAuthConfig() {
  // #665 (DEC-T39, ACC-E7): there is no mode that skips token validation; an environment that still
  // declares AUTH_BYPASS or DEV_USER_ID is ignored, so without the provider's address it does not start.
  if (!IDENTITY_URL || IDENTITY_URL.trim() === '') {
    throw new Error(
      'Falta IDENTITY_URL: la dirección de la instancia de Zitadel, de donde la api descarga las ' +
      'claves con las que valida los tokens.'
    );
  }
  // #626 (ACC-E7): sin el emisor o el proyecto, la api aceptaría tokens de cualquier proyecto u
  // organización de la instancia. No se arranca sin verificar: se lo reabriría por olvido.
  if (!expectedIssuer()) {
    throw new Error(
      'Falta IDENTITY_ISSUER: el emisor público de la instancia de Zitadel, el que va en el `iss` ' +
      'de los tokens. Sin él la api no puede verificar el emisor del token.'
    );
  }
  if (!projectId()) {
    throw new Error(
      'Falta ZITADEL_PROJECT_ID: el id del proyecto de Zitadel con los roles del producto. Sin él ' +
      'la api no puede verificar la audiencia del token ni leer sus roles.'
    );
  }
}

function getJwt(req: Request) {
  // Solo por header. El fallback por query param (`?jwt=`) se eliminó: los query params
  // quedan en logs de acceso, historial y Referer, y express-winston los registra.
  if (req.headers.authorization && req.headers.authorization.indexOf('Bearer') !== -1) {
    return req.headers.authorization.replace('Bearer ', '');
  }
  return undefined;
}

function validateToken(req: Request, res: Response, next: NextFunction) {
  const token = getJwt(req) as string;
  if (!token) {
    return res.status(401).json({
      code: 'unauthorized',
      message: 'Unauthorized'
    });
  }
  return decodeAuthToken(token)
    .then((decodedToken) => {
      req.token = token;
      req.decodedToken = decodedToken;
      req.decodedTokenRoles = getRolesFromToken(req.decodedToken);
      // Desde S-034 (D-6, H-5): `req.user` se arma DEL CLAIM ya verificado contra el JWKS, sin
      // consultar `users`. El `sub` no tiene que existir en la tabla — la fila es un espejo
      // best-effort (S-029), no una condición para operar. Mismo criterio que `buildActor`
      // (`lib/utils/bus/actor.ts`), que ya arma el sobre del bus de esta misma forma.
      req.user = {
        id: decodedToken.sub,
        name: decodedToken.name,
        username: decodedToken.preferred_username,
        email: decodedToken.email,
        roles: req.decodedTokenRoles,
      };
      return next();
    })
    .catch((error: Error) => {
      // The client gets the same 401 whatever the cause (DEC-T43); the reason goes only here.
      logger.warn(`Token refused (401) on ${req.method} ${req.path}: ${error?.message || error}`);
      return res.status(401).json({
        code: 'unauthorized',
        message: 'Unauthorized'
      });
    });
}

export default validateToken;
