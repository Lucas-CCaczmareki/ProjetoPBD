import express from 'express';
import cookieParser from 'cookie-parser';
import path from 'path';
import { fileURLToPath } from 'url';

import authRoutes from './routes/auth.js';
import adminRoutes from './routes/admin.js';
import atividadesRoutes from './routes/atividades.js';
import certificadosRoutes from './routes/certificados.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.static(path.join(__dirname, '../public')));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

app.get('/', (req, res) => res.redirect('/atividades'));
app.use(authRoutes);
app.use(adminRoutes);
app.use(atividadesRoutes);
app.use(certificadosRoutes);

app.listen(3000, () => console.log('http://localhost:3000'));
