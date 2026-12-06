import React from 'react';
import * as Select from '@radix-ui/react-select';
import {Check,ChevronDown} from 'lucide-react';
import {SITE} from './site.config';

export default function TopicSelect({value,onChange}){
  return <div className="composer-field"><span id="topic-label">Topic</span>
    <Select.Root value={value} onValueChange={onChange}>
      <Select.Trigger className="composer-control topic-trigger" aria-labelledby="topic-label topic-value">
        <Select.Value id="topic-value"/><Select.Icon asChild><ChevronDown size={17}/></Select.Icon>
      </Select.Trigger>
      <Select.Portal><Select.Content className="topic-options" position="popper" sideOffset={5} collisionPadding={12}>
        <Select.Viewport>{SITE.services.map(topic=><Select.Item className="topic-option" key={topic} value={topic}>
          <Select.ItemText>{topic}</Select.ItemText><Select.ItemIndicator><Check size={16}/></Select.ItemIndicator>
        </Select.Item>)}</Select.Viewport>
      </Select.Content></Select.Portal>
    </Select.Root></div>;
}
