const env = require('./configs/env');
const createError = require('http-errors');
const express = require('express');
const path = require('path');
const cookieParser = require('cookie-parser');
const logger = require('morgan');

const indexRouter = require('./routes/index');
const usersRouter = require('./routes/site.router');
const { log } = require('debug');
const route = require('./routes/index.js');
const passport = require('passport');
const session = require('express-session');
const app = express();
const hbsViewEngineConfig = require('./configs/hbsEngine');
const bodyParser = require('body-parser');
const cors = require('cors');

const authMiddleware = require('./middlewares/auth.middleware');

hbsViewEngineConfig(app);

app.use(
  cors({
    origin: env.APP_URL,
    credentials: true,
    'Access-Control-Allow-Origin': '*',
  }),
);

// parse application/json
app.use(bodyParser.json({ limit: '40mb' }));
app.use(bodyParser.urlencoded({ limit: '40mb', extended: false }));

app.use(express.json());
app.use(cookieParser());

// Sử dụng middleware session
app.use(
  session({
    secret: env.SESSION_SECRET,
    resave: true,
    saveUninitialized: true,
    cookie: {
      maxAge: 3600000,
      sameSite: 'Lax',
      // secure: false,
      // httpOnly: true,
      // path: '/',
      // expires: new Date(new Date().getTime() + 86409000)
    },
    // 1 ngày (đơn vị tính bằng mili giây)
  }),
);

// Cấu hình Passport và sử dụng session
app.use(passport.initialize());
app.use(passport.session());
app.use(passport.authenticate('session'));

if (process.env.NODE_ENV !== 'test') app.use(logger('tiny'));

app.use(express.static(path.join(__dirname, 'public')));

app.use(authMiddleware.getUserInfoHeader);

route(app);

// catch 404 and forward to error handler
app.use(function (req, res, next) {
  next(createError(404));
});

// error handler
app.use(function (err, req, res, next) {
  // set locals, only providing error in development
  res.locals.message = err.message;
  res.locals.error = req.app.get('env') === 'development' ? err : {};

  // render the error page
  res.status(err.status || 500);
  res.render('error', {
    title: 'Page not found',
    error_code: '404',
    error_msg: 'Không tìm thấy trang.',
    user_suggest: 'Vui lòng kiểm tra lại đường dẫn hoặc quay về trang chủ.',
    header: true,
    user: req.user || req.session.user,
    errors: res.locals.error,
  });
});

module.exports = app;
