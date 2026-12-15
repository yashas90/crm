/**
 * SQL for an Indian mobile national key.
 * 10 digits starting 6–9, or the same number with one leading 0 or 91.
 * A longer foreign number is not reduced to its last 10 digits.
 * `phoneSql` must be a trusted column expression, never request text.
 */
export function indianMobileKeySql(phoneSql: string): string {
  const digits = `regexp_replace(coalesce(${phoneSql}, ''), '[^0-9]', '', 'g')`;
  return `(
    case
      when length(${digits}) = 12
        and ${digits} like '91%'
        and substring(${digits} from 3) ~ '^[6-9][0-9]{9}$'
        then substring(${digits} from 3)
      when length(${digits}) = 11
        and ${digits} like '0%'
        and substring(${digits} from 2) ~ '^[6-9][0-9]{9}$'
        then substring(${digits} from 2)
      when length(${digits}) = 10 and ${digits} ~ '^[6-9][0-9]{9}$'
        then ${digits}
      else null
    end
  )`;
}
