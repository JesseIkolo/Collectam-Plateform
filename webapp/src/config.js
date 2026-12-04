// URL de base de l'API. En développement, le proxy CRA (package.json → "proxy")
// redirige /api vers le serveur Express.
const API_URL = process.env.REACT_APP_API_URL || '/api';

export default API_URL;
