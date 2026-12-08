// Node запускает .ts без сборки (--experimental-strip-types), но требует расширения
// в относительных импортах. Хук дописывает ".ts", как это делает сборщик Next.
import { register } from "node:module";

register("data:text/javascript," + encodeURIComponent(`
export async function resolve(specifier, context, next) {
  try { return await next(specifier, context); }
  catch (error) {
    if (specifier.startsWith(".") && !/\\.[cm]?[jt]sx?$/.test(specifier)) return next(specifier + ".ts", context);
    throw error;
  }
}`));
