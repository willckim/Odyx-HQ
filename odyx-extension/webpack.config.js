const path = require('path');
const HtmlWebpackPlugin = require('html-webpack-plugin');
const CopyWebpackPlugin = require('copy-webpack-plugin');

module.exports = (env, argv) => {
  const isProd = argv.mode === 'production';

  return {
    entry: {
      'background/service-worker': './src/background/service-worker.ts',
      'content/content-script': './src/content/content-script.ts',
      'overlay/overlay': './src/overlay/overlay.tsx',
    },
    output: {
      path: path.join(__dirname, 'dist'), 
      filename: '[name].js',
      clean: {
        keep: /assets\//, 
      },
    },
    resolve: {
      extensions: ['.ts', '.tsx', '.js', '.jsx'],
    },
    module: {
      rules: [
        {
          test: /\.tsx?$/,
          use: 'ts-loader',
          exclude: /node_modules/,
        },
        {
          test: /\.css$/,
          use: ['style-loader', 'css-loader'],
        },
      ],
    },
    plugins: [
      new HtmlWebpackPlugin({
        template: './src/overlay/overlay.html',
        filename: 'overlay/overlay.html',
        chunks: ['overlay/overlay'],
      }),
      new CopyWebpackPlugin({
        patterns: [
          {
            /**
             * FIX: Reconciled source to the LOCAL folder. 
             * This stops Webpack from reaching up into ODYX-HQ.
             */
            from: path.resolve(__dirname, 'manifest.json'),
            to: 'manifest.json', 
          },
          {
            from: path.resolve(__dirname, 'assets'),
            to: 'assets',
            noErrorOnMissing: true,
          },
          {
            from: path.resolve(__dirname, '_locales'),
            to: '_locales',
            noErrorOnMissing: true,
          },
        ],
      }),
    ],
    devtool: isProd ? false : 'cheap-module-source-map',
    optimization: {
      minimize: isProd,
    },
  };
};