module.exports = {
  module: { rules: [
    { test: /\.tsx?$/, exclude: /node_modules/, use: { loader: 'ts-loader', options: { transpileOnly: true, compilerOptions: { noEmit: false } } } },
    { test: /\.css$/, use: ['style-loader', 'css-loader'] },
    { test: /\.(svg|png|woff2|ttf)$/, type: 'asset/resource' }
  ] },
  resolve: { extensionAlias: { '.js': ['.ts', '.tsx', '.js'] }, extensions: ['.js', '.ts', '.tsx', '.json'] },
};
