import { CONTROL, Field } from './Field'

function Option({ option }) {
  const { value, label } =
    typeof option === 'string' ? { value: option, label: option } : option
  return <option value={value}>{label}</option>
}

// A labeled dropdown. `options` is a list of strings, { value, label }, or
// groups: { group: 'Red Line', options: [...] } (shown under a heading;
// the same value can be in more than one group).
export default function Select({ label, hint, error, options, ...props }) {
  return (
    <Field label={label} hint={hint} error={error}>
      {(ids) => (
        <select className={CONTROL} {...ids} {...props}>
          {options.map((option, i) =>
            option.group ? (
              <optgroup key={option.group} label={option.group}>
                {option.options.map((inner) => (
                  <Option key={inner.value ?? inner} option={inner} />
                ))}
              </optgroup>
            ) : (
              <Option key={option.value ?? option ?? i} option={option} />
            ),
          )}
        </select>
      )}
    </Field>
  )
}
