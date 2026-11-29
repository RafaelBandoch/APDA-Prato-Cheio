// Os arquivos de teste de API usam o mesmo banco PostgreSQL e chamam
// limparBanco() antes de cada caso. Em paralelo, um arquivo apagaria os
// dados do outro; por isso os arquivos rodam um de cada vez.
export default {
  test: {
    fileParallelism: false,
  },
};
