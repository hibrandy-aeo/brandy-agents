/** "D:\\pictures\\chart.png" is "chart.png" where there is only one line for it. */
export const onlyFileNames = (text: string) =>
  text
    .replace(/(^|[\s"'(])[a-z]:\\(?:[^\\\n"'<>|*?]+\\)*(?=[^\\\s])/gi, '$1')
    .replace(/(^|[\s"'(])(?:\/[^\s/]+)+\/(?=[^\s/])/g, '$1');
