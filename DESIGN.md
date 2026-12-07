# Diseño de Espacio de estudio

La interfaz está pensada para retomar una clase, estudiar en sus paneles y volver a la biblioteca. La navegación ocupa una columna en escritorio y pasa a la cabecera cuando la ventana se estrecha. El inicio pone el acceso a la clase y su avance por delante de las cifras agregadas. La tira de avance usa un segmento por clase en cursos cortos y una barra continua en cursos largos.

## Color

Cada familia define fondo, superficie de lectura, controles, texto, acento y colores de sintaxis. Los componentes consumen estos roles desde `src/themes.css`. El modo claro, oscuro o automático se selecciona aparte y el modo automático sigue la preferencia del sistema.

- One Dark Pro aporta gris pizarra, azul, violeta y verde. La variante clara es una adaptación para esta aplicación. [One Dark Pro](https://marketplace.visualstudio.com/items?itemName=zhuangtongfa.Material-theme)
- Dracula aporta fondos violáceos, lavanda y rosa. La variante clara es una adaptación para esta aplicación. [Paleta de Dracula](https://draculatheme.com/contribute)
- Tokyo Night toma tonos de las variantes Night y Day. [Tokyo Night](https://github.com/enkia/tokyo-night-vscode-theme)
- GitHub usa las familias Light y Dark Default como referencia. [GitHub Theme](https://github.com/primer/github-vscode-theme)
- Catppuccin toma Latte y Mocha como referencias. [Paleta Catppuccin](https://catppuccin.com/palette/)

## Superficies

- Los paneles comparten bordes visibles, fondos opacos y contraste de foco. Los controles del navegador siguen el esquema de color de la ventana.
- La tipografía de interfaz utiliza la familia del sistema de Windows. El código mantiene una fuente monoespaciada.
- El color identifica selección, acciones y avance. Los estados también se expresan mediante texto o iconos. Las animaciones usan las preferencias de la aplicación y del sistema.
